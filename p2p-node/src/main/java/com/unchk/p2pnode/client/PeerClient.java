package com.unchk.p2pnode.client;

import java.util.Optional;

public interface PeerClient {

    void uploadReplica(String peerBaseUrl, String filename, byte[] data);

    Optional<byte[]> downloadLocal(String peerBaseUrl, String filename);

    void deleteReplica(String peerBaseUrl, String filename);
}
