package com.unchk.p2pnode.controller;

import com.unchk.p2pnode.service.FileService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(FileController.class)
class FileControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private FileService fileService;

    // ---------------------------------------------------------------------
    // Cas passants
    // ---------------------------------------------------------------------

    @Test
    void uploadReturnsOkAndDelegatesToService() throws Exception {
        doNothing().when(fileService).saveFile(eq("demo.txt"), any(byte[].class), eq(false));

        mockMvc.perform(
                post("/files/{filename}", "demo.txt")
                        .contentType(MediaType.APPLICATION_OCTET_STREAM)
                        .content("payload".getBytes())
        )
                .andExpect(status().isOk())
                .andExpect(content().string("OK"));

        verify(fileService).saveFile(eq("demo.txt"), any(byte[].class), eq(false));
    }

    @Test
    void uploadHonoursReplicatedHeader() throws Exception {
        doNothing().when(fileService).saveFile(eq("demo.txt"), any(byte[].class), eq(true));

        mockMvc.perform(
                post("/files/{filename}", "demo.txt")
                        .header("X-Replicated", "true")
                        .contentType(MediaType.APPLICATION_OCTET_STREAM)
                        .content("payload".getBytes())
        )
                .andExpect(status().isOk())
                .andExpect(content().string("REPLICATED"));

        verify(fileService).saveFile(eq("demo.txt"), any(byte[].class), eq(true));
    }

    @Test
    void downloadReturnsBinaryWithAttachmentDisposition() throws Exception {
        when(fileService.getFile("demo.txt")).thenReturn("payload".getBytes());

        mockMvc.perform(get("/files/{filename}", "demo.txt"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", MediaType.APPLICATION_OCTET_STREAM_VALUE))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("demo.txt")))
                .andExpect(content().bytes("payload".getBytes()));
    }

    @Test
    void internalDownloadCallsLocalEndpointOnly() throws Exception {
        when(fileService.getLocalFile("demo.txt")).thenReturn("local".getBytes());

        mockMvc.perform(get("/files/internal/{filename}", "demo.txt"))
                .andExpect(status().isOk())
                .andExpect(content().bytes("local".getBytes()));

        verify(fileService).getLocalFile("demo.txt");
    }

    @Test
    void listReturnsJsonArray() throws Exception {
        when(fileService.listLocalFiles()).thenReturn(List.of("a.txt", "b.txt"));

        mockMvc.perform(get("/files"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0]").value("a.txt"))
                .andExpect(jsonPath("$[1]").value("b.txt"));
    }

    // ---------------------------------------------------------------------
    // Cas non passants
    // ---------------------------------------------------------------------

    @Test
    void uploadPropagatesBadRequestFromService() throws Exception {
        doThrow(new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid filename"))
                .when(fileService).saveFile(eq(".."), any(byte[].class), anyBoolean());

        mockMvc.perform(
                post("/files/{filename}", "..")
                        .contentType(MediaType.APPLICATION_OCTET_STREAM)
                        .content("x".getBytes())
        )
                .andExpect(status().isBadRequest());
    }

    @Test
    void downloadPropagatesNotFoundWhenServiceThrows() throws Exception {
        when(fileService.getFile("absent.txt"))
                .thenThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found"));

        mockMvc.perform(get("/files/{filename}", "absent.txt"))
                .andExpect(status().isNotFound());
    }

    @Test
    void internalDownloadReturns404WhenLocalFileMissing() throws Exception {
        when(fileService.getLocalFile("absent.txt"))
                .thenThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found locally"));

        mockMvc.perform(get("/files/internal/{filename}", "absent.txt"))
                .andExpect(status().isNotFound());
    }

    @Test
    void deleteReturnsOkAndDelegatesLocalDeletion() throws Exception {
        doNothing().when(fileService).deleteFile(eq("demo.txt"), eq(false));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/files/{filename}", "demo.txt"))
                .andExpect(status().isOk())
                .andExpect(content().string("OK"));

        verify(fileService).deleteFile(eq("demo.txt"), eq(false));
    }

    @Test
    void deleteHonoursReplicatedHeader() throws Exception {
        doNothing().when(fileService).deleteFile(eq("demo.txt"), eq(true));

        mockMvc.perform(
                org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/files/{filename}", "demo.txt")
                        .header("X-Replicated", "true")
        )
                .andExpect(status().isOk())
                .andExpect(content().string("REPLICATED"));

        verify(fileService).deleteFile(eq("demo.txt"), eq(true));
    }

    @Test
    void deletePropagatesNotFoundWhenServiceThrows() throws Exception {
        doThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found"))
                .when(fileService).deleteFile(eq("absent.txt"), anyBoolean());

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/files/{filename}", "absent.txt"))
                .andExpect(status().isNotFound());
    }

    @Test
    void uploadWithWrongContentTypeReturns415() throws Exception {
        mockMvc.perform(
                post("/files/{filename}", "demo.txt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}")
        )
                .andExpect(status().isUnsupportedMediaType());
    }
}
