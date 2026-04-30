import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Component, ElementRef, inject, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { getNodeOptions, type NodeOption } from './runtime-config';

type MessageTone = 'success' | 'error' | 'info';
type PreviewKind = 'image' | 'pdf' | 'text' | 'binary';

export type PreviewState = {
  open: boolean;
  filename: string;
  kind: PreviewKind;
  blobUrl: string | null;
  text: string | null;
};

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {

  private readonly http = inject(HttpClient);

  @ViewChild('fileInput') fileInput?: ElementRef<HTMLInputElement>;

  readonly nodes: NodeOption[] = getNodeOptions();

  selectedNodeUrl = this.nodes[0].url;
  localFiles: string[] = [];
  downloadName = '';
  selectedFile: File | null = null;
  message = 'Sélectionne un nœud puis charge sa liste locale.';
  messageTone: MessageTone = 'info';
  loading = false;

  preview: PreviewState = {
    open: false,
    filename: '',
    kind: 'binary',
    blobUrl: null,
    text: null
  };

  constructor() {
    void this.refreshFiles();
  }

  get selectedNodeLabel(): string {
    return this.nodes.find((node) => node.url === this.selectedNodeUrl)?.label ?? 'Node';
  }

  async refreshFiles(): Promise<void> {
    this.loading = true;
    try {
      this.localFiles = await firstValueFrom(
        this.http.get<string[]>(`${this.selectedNodeUrl}/files`)
      );
      this.setMessage(`Liste locale chargée depuis ${this.selectedNodeLabel}.`, 'info');
    } catch (error) {
      this.localFiles = [];
      this.setMessage(this.describeError('Impossible de charger la liste locale', error), 'error');
    } finally {
      this.loading = false;
    }
  }

  onNodeChange(): void {
    void this.refreshFiles();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile = input.files?.item(0) ?? null;
  }

  async uploadSelectedFile(): Promise<void> {
    if (!this.selectedFile) {
      this.setMessage('Choisis un fichier avant de lancer l’upload.', 'error');
      return;
    }

    this.loading = true;
    try {
      const body = new Blob([await this.selectedFile.arrayBuffer()], {
        type: 'application/octet-stream'
      });

      await firstValueFrom(
        this.http.post(
          `${this.selectedNodeUrl}/files/${encodeURIComponent(this.selectedFile.name)}`,
          body,
          {
            headers: new HttpHeaders({ 'Content-Type': 'application/octet-stream' }),
            responseType: 'text'
          }
        )
      );

      this.setMessage(
        `Fichier '${this.selectedFile.name}' envoyé vers ${this.selectedNodeLabel}. La réplication est gérée côté backend.`,
        'success'
      );
      this.selectedFile = null;
      this.resetFileInput();
      await this.refreshFiles();
    } catch (error) {
      this.setMessage(this.describeError('Échec de l’upload', error), 'error');
    } finally {
      this.loading = false;
    }
  }

  async downloadFile(filename?: string): Promise<void> {
    const targetFilename = (filename ?? this.downloadName).trim();
    if (!targetFilename) {
      this.setMessage('Indique un nom de fichier à télécharger.', 'error');
      return;
    }

    this.loading = true;
    try {
      const fileBlob = await firstValueFrom(
        this.http.get(`${this.selectedNodeUrl}/files/${encodeURIComponent(targetFilename)}`, {
          responseType: 'blob'
        })
      );

      this.triggerBrowserDownload(targetFilename, fileBlob);
      this.setMessage(`Téléchargement distribué de '${targetFilename}' réussi depuis ${this.selectedNodeLabel}.`, 'success');
    } catch (error) {
      this.setMessage(this.describeError('Téléchargement impossible', error), 'error');
    } finally {
      this.loading = false;
    }
  }

  async deleteFile(filename: string): Promise<void> {
    if (!filename) {
      return;
    }
    if (!this.confirmDeletion(filename)) {
      return;
    }

    this.loading = true;
    try {
      await firstValueFrom(
        this.http.delete(
          `${this.selectedNodeUrl}/files/${encodeURIComponent(filename)}`,
          { responseType: 'text' }
        )
      );
      this.setMessage(
        `Fichier '${filename}' supprimé sur ${this.selectedNodeLabel} et propagé aux pairs.`,
        'success'
      );
      await this.refreshFiles();
    } catch (error) {
      this.setMessage(this.describeError('Suppression impossible', error), 'error');
    } finally {
      this.loading = false;
    }
  }

  async previewFile(filename: string): Promise<void> {
    if (!filename) {
      return;
    }
    this.loading = true;
    try {
      const fileBlob = await firstValueFrom(
        this.http.get(`${this.selectedNodeUrl}/files/${encodeURIComponent(filename)}`, {
          responseType: 'blob'
        })
      );
      await this.openPreview(filename, fileBlob);
      this.setMessage(`Aperçu de '${filename}' ouvert.`, 'info');
    } catch (error) {
      this.setMessage(this.describeError('Aperçu impossible', error), 'error');
    } finally {
      this.loading = false;
    }
  }

  closePreview(): void {
    if (this.preview.blobUrl) {
      URL.revokeObjectURL(this.preview.blobUrl);
    }
    this.preview = {
      open: false,
      filename: '',
      kind: 'binary',
      blobUrl: null,
      text: null
    };
  }

  trackByFilename(_: number, filename: string): string {
    return filename;
  }

  protected confirmDeletion(filename: string): boolean {
    return window.confirm(
      `Supprimer définitivement '${filename}' sur ${this.selectedNodeLabel} et ses pairs ?`
    );
  }

  private async openPreview(filename: string, fileBlob: Blob): Promise<void> {
    this.closePreview();
    const kind = this.guessPreviewKind(filename);

    if (kind === 'text') {
      const text = await fileBlob.text();
      this.preview = { open: true, filename, kind, blobUrl: null, text };
      return;
    }

    const blobUrl = URL.createObjectURL(fileBlob);
    this.preview = { open: true, filename, kind, blobUrl, text: null };
  }

  private guessPreviewKind(filename: string): PreviewKind {
    const lower = filename.toLowerCase();
    const dotIndex = lower.lastIndexOf('.');
    const extension = dotIndex >= 0 ? lower.slice(dotIndex + 1) : '';

    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(extension)) {
      return 'image';
    }
    if (extension === 'pdf') {
      return 'pdf';
    }
    if (
      ['txt', 'md', 'csv', 'log', 'json', 'xml', 'yml', 'yaml', 'js', 'ts', 'css', 'html'].includes(
        extension
      )
    ) {
      return 'text';
    }
    return 'binary';
  }

  private triggerBrowserDownload(filename: string, fileBlob: Blob): void {
    const objectUrl = URL.createObjectURL(fileBlob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(objectUrl);
  }

  private resetFileInput(): void {
    if (this.fileInput) {
      this.fileInput.nativeElement.value = '';
    }
  }

  private setMessage(message: string, tone: MessageTone): void {
    this.message = message;
    this.messageTone = tone;
  }

  private describeError(prefix: string, error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return `${prefix} : nœud ${this.selectedNodeLabel} injoignable. Vérifie qu'il est démarré et accessible.`;
      }
      if (error.status === 404) {
        return `${prefix} : fichier introuvable sur le réseau P2P. La recherche utilise le nom exact (extension comprise).`;
      }
      const details =
        typeof error.error === 'string' && error.error.trim().length > 0
          ? error.error
          : `${error.status} ${error.statusText}`.trim();
      return `${prefix} : ${details}`;
    }

    return `${prefix} : erreur inconnue`;
  }
}
