package com.unchk.p2pnode.service;

import com.unchk.p2pnode.client.PeerClient;
import com.unchk.p2pnode.config.NodeConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

@Service
public class FileService {

    private static final Logger logger = LoggerFactory.getLogger(FileService.class);
    private static final int MAX_FILENAME_LENGTH = 255;

    private final NodeConfig config;
    private final PeerClient peerClient;

    public FileService(NodeConfig config, PeerClient peerClient) {
        this.config = config;
        this.peerClient = peerClient;
    }

    public void saveFile(String filename, byte[] data, boolean replicated) {
        Path filePath = resolveFilePath(filename);

        try {
            Files.createDirectories(filePath.getParent());
            Files.write(filePath, data, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
            logger.info("[{}] File '{}' saved locally in {}", config.getId(), filename, config.getStorage());
        } catch (IOException exception) {
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "Unable to save file locally",
                    exception
            );
        }

        if (!replicated) {
            replicateFile(filename, data);
        }
    }

    public byte[] getFile(String filename) {
        try {
            Optional<byte[]> localFile = readLocalFile(filename);
            if (localFile.isPresent()) {
                logger.info("[{}] File '{}' served from local storage", config.getId(), filename);
                return localFile.get();
            }

            logger.info("[{}] File '{}' not found locally, searching peers", config.getId(), filename);
            byte[] remoteFile = searchInPeers(filename);
            if (remoteFile != null) {
                return remoteFile;
            }
        } catch (IOException exception) {
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "Unable to read file",
                    exception
            );
        }

        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found");
    }

    public byte[] getLocalFile(String filename) {
        try {
            return readLocalFile(filename)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found locally"));
        } catch (IOException exception) {
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "Unable to read file locally",
                    exception
            );
        }
    }

    public void deleteFile(String filename, boolean replicated) {
        Path filePath = resolveFilePath(filename);

        boolean wasPresentLocally;
        try {
            wasPresentLocally = Files.deleteIfExists(filePath);
            if (wasPresentLocally) {
                logger.info("[{}] File '{}' deleted from local storage", config.getId(), filename);
            } else {
                logger.info("[{}] File '{}' was not present locally", config.getId(), filename);
            }
        } catch (IOException exception) {
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "Unable to delete file locally",
                    exception
            );
        }

        if (replicated) {
            if (!wasPresentLocally) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found locally");
            }
            return;
        }

        boolean deletedOnPeer = propagateDeletion(filename);

        if (!wasPresentLocally && !deletedOnPeer) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found on this node nor on its peers");
        }
    }

    public List<String> listLocalFiles() {
        try {
            Path storageDirectory = storageDirectory();
            if (Files.notExists(storageDirectory)) {
                return List.of();
            }

            try (var stream = Files.list(storageDirectory)) {
                return stream
                        .filter(Files::isRegularFile)
                        .map(path -> path.getFileName().toString())
                        .sorted(Comparator.naturalOrder())
                        .toList();
            }
        } catch (IOException exception) {
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "Unable to list local files",
                    exception
            );
        }
    }

    private void replicateFile(String filename, byte[] data) {
        List<String> orderedPeers = orderedPeers(filename);
        int requiredReplicas = Math.min(Math.max(config.getReplicationFactor() - 1, 0), orderedPeers.size());

        if (requiredReplicas == 0) {
            logger.info("[{}] No peer replication required for '{}'", config.getId(), filename);
            return;
        }

        int successfulReplications = 0;
        for (String peer : orderedPeers) {
            try {
                logger.info("[{}] Replicating '{}' to {}", config.getId(), filename, peer);
                peerClient.uploadReplica(peer, filename, data);
                successfulReplications++;
                logger.info("[{}] Replication of '{}' succeeded on {}", config.getId(), filename, peer);

                if (successfulReplications >= requiredReplicas) {
                    break;
                }
            } catch (RuntimeException exception) {
                logger.warn("[{}] Replication of '{}' failed on {}: {}", config.getId(), filename, peer, exception.getMessage());
            }
        }

        if (successfulReplications < requiredReplicas) {
            logger.warn(
                    "[{}] Replication of '{}' incomplete: {}/{} target replicas reached",
                    config.getId(),
                    filename,
                    successfulReplications,
                    requiredReplicas
            );
        }
    }

    private boolean propagateDeletion(String filename) {
        boolean deletedAnywhere = false;
        for (String peer : orderedPeers(filename)) {
            try {
                logger.info("[{}] Propagating deletion of '{}' to {}", config.getId(), filename, peer);
                peerClient.deleteReplica(peer, filename);
                deletedAnywhere = true;
            } catch (RuntimeException exception) {
                logger.warn(
                        "[{}] Deletion of '{}' on peer {} failed: {}",
                        config.getId(),
                        filename,
                        peer,
                        exception.getMessage()
                );
            }
        }
        return deletedAnywhere;
    }

    private byte[] searchInPeers(String filename) {
        for (String peer : orderedPeers(filename)) {
            try {
                logger.info("[{}] Searching '{}' on peer {}", config.getId(), filename, peer);
                Optional<byte[]> data = peerClient.downloadLocal(peer, filename);
                if (data.isPresent()) {
                    logger.info("[{}] File '{}' found on peer {}", config.getId(), filename, peer);
                    return data.get();
                }
            } catch (RuntimeException exception) {
                logger.warn("[{}] Peer {} unavailable while searching '{}': {}", config.getId(), peer, filename, exception.getMessage());
            }
        }

        return null;
    }

    private Optional<byte[]> readLocalFile(String filename) throws IOException {
        Path filePath = resolveFilePath(filename);
        if (Files.notExists(filePath) || Files.isDirectory(filePath)) {
            return Optional.empty();
        }

        return Optional.of(Files.readAllBytes(filePath));
    }

    private Path resolveFilePath(String filename) {
        validateFilename(filename);

        Path storage = storageDirectory().toAbsolutePath().normalize();
        Path resolved = storage.resolve(filename).normalize();

        if (!resolved.startsWith(storage) || resolved.getParent() == null
                || !resolved.getParent().equals(storage)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid filename");
        }

        return resolved;
    }

    private Path storageDirectory() {
        Path storage = Path.of(config.getStorage()).toAbsolutePath().normalize();
        try {
            Files.createDirectories(storage);
        } catch (IOException exception) {
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "Unable to initialize storage directory",
                    exception
            );
        }
        return storage;
    }

    private void validateFilename(String filename) {
        if (!StringUtils.hasText(filename)) {
            reject("Filename must not be empty");
        }
        if (filename.length() > MAX_FILENAME_LENGTH) {
            reject("Filename exceeds " + MAX_FILENAME_LENGTH + " characters");
        }
        if (filename.equals(".") || filename.equals("..")) {
            reject("Filename must not be '.' or '..'");
        }
        for (int index = 0; index < filename.length(); index++) {
            char character = filename.charAt(index);
            if (character == '/' || character == '\\' || character == '\0' || character < 0x20) {
                reject("Filename contains an illegal character");
            }
        }
    }

    private void reject(String message) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private List<String> orderedPeers(String filename) {
        List<String> peers = config.getPeers() == null ? List.of() : config.getPeers();
        List<String> sanitizedPeers = peers.stream()
                .filter(StringUtils::hasText)
                .map(String::trim)
                .distinct()
                .toList();

        if (sanitizedPeers.isEmpty()) {
            return List.of();
        }

        int offset = Math.floorMod(filename.hashCode(), sanitizedPeers.size());
        List<String> ordered = new ArrayList<>(sanitizedPeers.size());
        for (int index = 0; index < sanitizedPeers.size(); index++) {
            ordered.add(sanitizedPeers.get((offset + index) % sanitizedPeers.size()));
        }
        return ordered;
    }
}
