package com.unchk.p2pnode.controller;

import com.unchk.p2pnode.service.FileService;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/files")
public class FileController {

    private final FileService fileService;

    public FileController(FileService fileService) {
        this.fileService = fileService;
    }

    @PostMapping(value = "/{filename}", consumes = MediaType.APPLICATION_OCTET_STREAM_VALUE)
    public ResponseEntity<String> upload(
            @PathVariable String filename,
            @RequestHeader(name = "X-Replicated", defaultValue = "false") boolean replicated,
            @RequestBody byte[] data
    ) {
        fileService.saveFile(filename, data, replicated);
        return ResponseEntity.ok(replicated ? "REPLICATED" : "OK");
    }

    @GetMapping("/{filename}")
    public ResponseEntity<byte[]> download(@PathVariable String filename) {
        return buildBinaryResponse(filename, fileService.getFile(filename));
    }

    @GetMapping("/internal/{filename}")
    public ResponseEntity<byte[]> downloadLocalOnly(@PathVariable String filename) {
        return buildBinaryResponse(filename, fileService.getLocalFile(filename));
    }

    @GetMapping
    public ResponseEntity<List<String>> listLocalFiles() {
        return ResponseEntity.ok(fileService.listLocalFiles());
    }

    @DeleteMapping("/{filename}")
    public ResponseEntity<String> delete(
            @PathVariable String filename,
            @RequestHeader(name = "X-Replicated", defaultValue = "false") boolean replicated
    ) {
        fileService.deleteFile(filename, replicated);
        return ResponseEntity.ok(replicated ? "REPLICATED" : "OK");
    }

    private ResponseEntity<byte[]> buildBinaryResponse(String filename, byte[] data) {
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(filename).build().toString()
                )
                .body(data);
    }
}
