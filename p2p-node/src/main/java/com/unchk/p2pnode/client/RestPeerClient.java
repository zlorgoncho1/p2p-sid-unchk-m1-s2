package com.unchk.p2pnode.client;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.Optional;

@Component
public class RestPeerClient implements PeerClient {

    private static final String REPLICATION_HEADER = "X-Replicated";

    private final RestClient restClient;

    public RestPeerClient() {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(2_000);
        requestFactory.setReadTimeout(2_000);
        this.restClient = RestClient.builder().requestFactory(requestFactory).build();
    }

    @Override
    public void uploadReplica(String peerBaseUrl, String filename, byte[] data) {
        restClient.post()
                .uri(peerBaseUrl + "/files/{filename}", filename)
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(REPLICATION_HEADER, "true")
                .body(data)
                .retrieve()
                .toBodilessEntity();
    }

    @Override
    public Optional<byte[]> downloadLocal(String peerBaseUrl, String filename) {
        try {
            byte[] body = restClient.get()
                    .uri(peerBaseUrl + "/files/internal/{filename}", filename)
                    .retrieve()
                    .body(byte[].class);
            return Optional.ofNullable(body);
        } catch (HttpClientErrorException.NotFound notFound) {
            return Optional.empty();
        } catch (RestClientException exception) {
            throw exception;
        }
    }

    @Override
    public void deleteReplica(String peerBaseUrl, String filename) {
        try {
            restClient.delete()
                    .uri(peerBaseUrl + "/files/{filename}", filename)
                    .header(REPLICATION_HEADER, "true")
                    .retrieve()
                    .toBodilessEntity();
        } catch (HttpClientErrorException.NotFound notFound) {
            // Le pair n'avait déjà plus le fichier : suppression considérée réussie.
        }
    }
}
