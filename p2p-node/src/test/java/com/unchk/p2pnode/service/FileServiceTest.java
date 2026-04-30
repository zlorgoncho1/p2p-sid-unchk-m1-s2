package com.unchk.p2pnode.service;

import com.unchk.p2pnode.client.PeerClient;
import com.unchk.p2pnode.config.NodeConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FileServiceTest {

    @TempDir
    Path tempDir;

    private NodeConfig nodeConfig;
    private FakePeerClient peerClient;
    private FileService fileService;

    @BeforeEach
    void setUp() {
        nodeConfig = new NodeConfig();
        nodeConfig.setId("node-test");
        nodeConfig.setStorage(tempDir.resolve("storage").toString());
        nodeConfig.setPeers(List.of("http://peer-a", "http://peer-b", "http://peer-c"));
        nodeConfig.setReplicationFactor(3);

        peerClient = new FakePeerClient();
        fileService = new FileService(nodeConfig, peerClient);
    }

    @Test
    void saveFileStoresFileLocally() throws Exception {
        byte[] data = "bonjour".getBytes();

        fileService.saveFile("notes.txt", data, true);

        assertArrayEquals(data, Files.readAllBytes(tempDir.resolve("storage/notes.txt")));
    }

    @Test
    void saveFileAcceptsSpacesAndCommas() throws Exception {
        byte[] data = "image".getBytes();
        String filename = "ChatGPT Image Mar 31, 2026, 04_58_48 PM.png";

        fileService.saveFile(filename, data, true);

        assertArrayEquals(data, Files.readAllBytes(tempDir.resolve("storage").resolve(filename)));
    }

    @Test
    void saveFileAcceptsAccentsAndParentheses() throws Exception {
        byte[] data = "doc".getBytes();
        String filename = "résumé (v2).pdf";

        fileService.saveFile(filename, data, true);

        assertArrayEquals(data, Files.readAllBytes(tempDir.resolve("storage").resolve(filename)));
    }

    @Test
    void saveFileRejectsForwardSlash() {
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fileService.saveFile("a/b.txt", "x".getBytes(), true)
        );
        assertEquals(HttpStatus.BAD_REQUEST, exception.getStatusCode());
    }

    @Test
    void saveFileRejectsBackslash() {
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fileService.saveFile("a\\b.txt", "x".getBytes(), true)
        );
        assertEquals(HttpStatus.BAD_REQUEST, exception.getStatusCode());
    }

    @Test
    void saveFileRejectsDotDot() {
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fileService.saveFile("..", "x".getBytes(), true)
        );
        assertEquals(HttpStatus.BAD_REQUEST, exception.getStatusCode());
    }

    @Test
    void saveFileRejectsEmpty() {
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fileService.saveFile("   ", "x".getBytes(), true)
        );
        assertEquals(HttpStatus.BAD_REQUEST, exception.getStatusCode());
    }

    @Test
    void saveFileRejectsTooLong() {
        String filename = "a".repeat(256) + ".txt";
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fileService.saveFile(filename, "x".getBytes(), true)
        );
        assertEquals(HttpStatus.BAD_REQUEST, exception.getStatusCode());
    }

    @Test
    void saveFileRejectsControlCharacter() {
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fileService.saveFile("a" + (char) 0x01 + "b.txt", "x".getBytes(), true)
        );
        assertEquals(HttpStatus.BAD_REQUEST, exception.getStatusCode());
    }

    @Test
    void getFileReturnsLocalFileBeforeSearchingPeers() {
        byte[] data = "local-data".getBytes();
        fileService.saveFile("local.txt", data, true);
        peerClient.localFiles.put(key("http://peer-a", "local.txt"), Optional.of("remote".getBytes()));

        byte[] result = fileService.getFile("local.txt");

        assertArrayEquals(data, result);
        assertEquals(List.of(), peerClient.downloadAttempts);
    }

    @Test
    void saveFileReplicatesInDeterministicOrderUntilReplicaTargetIsReached() {
        byte[] data = "replicate".getBytes();
        String filename = "memo.txt";

        fileService.saveFile(filename, data, false);

        List<String> expectedOrder = orderedPeers(filename).subList(0, 2);
        assertEquals(expectedOrder, peerClient.uploadAttempts);
    }

    @Test
    void saveFileContinuesWhenOnePeerIsUnavailable() {
        byte[] data = "replicate".getBytes();
        String filename = "report.txt";
        List<String> order = orderedPeers(filename);

        peerClient.failingUploads.add(order.get(0));

        fileService.saveFile(filename, data, false);

        assertEquals(List.of(order.get(0), order.get(1), order.get(2)), peerClient.uploadAttempts);
        assertEquals(List.of(order.get(1), order.get(2)), peerClient.successfulUploads);
    }

    @Test
    void getFileSearchesPeersAndIgnoresMissingResponses() {
        String filename = "shared.txt";
        List<String> order = orderedPeers(filename);

        peerClient.localFiles.put(key(order.get(0), filename), Optional.empty());
        peerClient.localFiles.put(key(order.get(1), filename), Optional.of("from-peer".getBytes()));

        byte[] result = fileService.getFile(filename);

        assertArrayEquals("from-peer".getBytes(), result);
        assertEquals(List.of(order.get(0), order.get(1)), peerClient.downloadAttempts);
    }

    @Test
    void getFileContinuesSearchWhenPeerIsUnavailable() {
        String filename = "backup.txt";
        List<String> order = orderedPeers(filename);

        peerClient.failingDownloads.add(order.get(0));
        peerClient.localFiles.put(key(order.get(1), filename), Optional.of("survives".getBytes()));

        byte[] result = fileService.getFile(filename);

        assertArrayEquals("survives".getBytes(), result);
        assertEquals(List.of(order.get(0), order.get(1)), peerClient.downloadAttempts);
    }

    @Test
    void getFileThrowsNotFoundWhenAbsentLocallyAndOnPeers() {
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fileService.getFile("missing.txt")
        );

        assertEquals(HttpStatus.NOT_FOUND, exception.getStatusCode());
    }

    @Test
    void deleteFileRemovesLocalCopyAndPropagatesToPeers() throws Exception {
        fileService.saveFile("memo.txt", "data".getBytes(), true);
        assertTrue(Files.exists(tempDir.resolve("storage/memo.txt")));

        fileService.deleteFile("memo.txt", false);

        assertFalse(Files.exists(tempDir.resolve("storage/memo.txt")));
        assertEquals(orderedPeers("memo.txt"), peerClient.deleteAttempts);
    }

    @Test
    void deleteFileFromReplicaIsLocalOnly() throws Exception {
        fileService.saveFile("replica.txt", "data".getBytes(), true);

        fileService.deleteFile("replica.txt", true);

        assertFalse(Files.exists(tempDir.resolve("storage/replica.txt")));
        assertEquals(List.of(), peerClient.deleteAttempts);
    }

    @Test
    void deleteFileRejectsInvalidFilename() {
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fileService.deleteFile("..", true)
        );
        assertEquals(HttpStatus.BAD_REQUEST, exception.getStatusCode());
    }

    @Test
    void deleteFileFromReplicaThrowsNotFoundWhenLocalAbsent() {
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fileService.deleteFile("ghost.txt", true)
        );
        assertEquals(HttpStatus.NOT_FOUND, exception.getStatusCode());
        assertEquals(List.of(), peerClient.deleteAttempts);
    }

    @Test
    void deleteFileThrowsNotFoundWhenAbsentLocallyAndOnEveryPeer() {
        peerClient.failingDeletes.addAll(orderedPeers("ghost.txt"));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fileService.deleteFile("ghost.txt", false)
        );
        assertEquals(HttpStatus.NOT_FOUND, exception.getStatusCode());
    }

    @Test
    void deleteFileSucceedsWhenSomePeersFail() throws Exception {
        fileService.saveFile("partial.txt", "data".getBytes(), true);
        peerClient.failingDeletes.add(orderedPeers("partial.txt").get(0));

        fileService.deleteFile("partial.txt", false);

        assertFalse(Files.exists(tempDir.resolve("storage/partial.txt")));
        assertEquals(orderedPeers("partial.txt"), peerClient.deleteAttempts);
    }

    private List<String> orderedPeers(String filename) {
        List<String> peers = nodeConfig.getPeers();
        int offset = Math.floorMod(filename.hashCode(), peers.size());
        List<String> ordered = new ArrayList<>(peers.size());
        for (int index = 0; index < peers.size(); index++) {
            ordered.add(peers.get((offset + index) % peers.size()));
        }
        return ordered;
    }

    private String key(String peer, String filename) {
        return peer + "::" + filename;
    }

    private static class FakePeerClient implements PeerClient {

        private final List<String> uploadAttempts = new ArrayList<>();
        private final List<String> successfulUploads = new ArrayList<>();
        private final List<String> downloadAttempts = new ArrayList<>();
        private final List<String> deleteAttempts = new ArrayList<>();
        private final List<String> failingUploads = new ArrayList<>();
        private final List<String> failingDownloads = new ArrayList<>();
        private final List<String> failingDeletes = new ArrayList<>();
        private final Map<String, Optional<byte[]>> localFiles = new LinkedHashMap<>();

        @Override
        public void uploadReplica(String peerBaseUrl, String filename, byte[] data) {
            uploadAttempts.add(peerBaseUrl);
            if (failingUploads.contains(peerBaseUrl)) {
                throw new ResourceAccessException("Peer unavailable");
            }
            successfulUploads.add(peerBaseUrl);
            localFiles.put(peerBaseUrl + "::" + filename, Optional.of(data));
        }

        @Override
        public Optional<byte[]> downloadLocal(String peerBaseUrl, String filename) {
            downloadAttempts.add(peerBaseUrl);
            if (failingDownloads.contains(peerBaseUrl)) {
                throw new ResourceAccessException("Peer unavailable");
            }
            return localFiles.getOrDefault(peerBaseUrl + "::" + filename, Optional.empty());
        }

        @Override
        public void deleteReplica(String peerBaseUrl, String filename) {
            deleteAttempts.add(peerBaseUrl);
            if (failingDeletes.contains(peerBaseUrl)) {
                throw new ResourceAccessException("Peer unavailable");
            }
            localFiles.remove(peerBaseUrl + "::" + filename);
        }
    }
}
