import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';

import { AppComponent } from './app.component';

const NODE_A = 'http://localhost:5100';
const NODE_B = 'http://localhost:5001';
const NODE_C = 'http://localhost:5002';

describe('AppComponent', () => {
  let fixture: ComponentFixture<AppComponent>;
  let component: AppComponent;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    (window as any).__P2P_RUNTIME_CONFIG__ = {
      nodes: [
        { label: 'Node A', url: NODE_A },
        { label: 'Node B', url: NODE_B },
        { label: 'Node C', url: NODE_C }
      ]
    };

    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    fixture = TestBed.createComponent(AppComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    delete (window as any).__P2P_RUNTIME_CONFIG__;
  });

  function flushInitialList(files: string[] = []): void {
    const request = httpMock.expectOne(`${NODE_A}/files`);
    expect(request.request.method).toBe('GET');
    request.flush(files);
  }

  async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  }

  function makeFakeFile(name: string, bytes: number[]): File {
    const file = new File([new Uint8Array(bytes)], name);
    spyOn(file, 'arrayBuffer').and.returnValue(
      Promise.resolve(new Uint8Array(bytes).buffer)
    );
    return file;
  }

  // ---------------------------------------------------------------------------
  // Scénarios passants
  // ---------------------------------------------------------------------------

  it('charge la liste locale du premier nœud au démarrage', async () => {
    fixture.detectChanges();
    flushInitialList(['demo.txt', 'rapport.pdf']);
    await fixture.whenStable();

    expect(component.localFiles).toEqual(['demo.txt', 'rapport.pdf']);
    expect(component.message).toContain('Liste locale chargée');
    expect(component.messageTone).toBe('info');
  });

  it('rafraîchit la liste quand on change de nœud', async () => {
    fixture.detectChanges();
    flushInitialList([]);
    await fixture.whenStable();

    component.selectedNodeUrl = NODE_B;
    component.onNodeChange();

    const request = httpMock.expectOne(`${NODE_B}/files`);
    request.flush(['from-b.txt']);
    await fixture.whenStable();

    expect(component.localFiles).toEqual(['from-b.txt']);
    expect(component.selectedNodeLabel).toBe('Node B');
  });

  it('upload un fichier puis rafraîchit la liste', async () => {
    fixture.detectChanges();
    flushInitialList([]);
    await fixture.whenStable();

    const file = makeFakeFile('demo.txt', [1, 2, 3]);
    component.selectedFile = file;

    const uploadPromise = component.uploadSelectedFile();
    await flushMicrotasks();

    const uploadReq = httpMock.expectOne(`${NODE_A}/files/demo.txt`);
    expect(uploadReq.request.method).toBe('POST');
    expect(uploadReq.request.headers.get('Content-Type')).toBe(
      'application/octet-stream'
    );
    uploadReq.flush('OK');
    await flushMicrotasks();

    const refreshReq = httpMock.expectOne(`${NODE_A}/files`);
    refreshReq.flush(['demo.txt']);

    await uploadPromise;

    expect(component.localFiles).toEqual(['demo.txt']);
    expect(component.message).toContain('Liste locale chargée');
    expect(component.messageTone).toBe('info');
    expect(component.selectedFile).toBeNull();
  });

  it('encode les noms de fichiers contenant des espaces dans l’URL d’upload', async () => {
    fixture.detectChanges();
    flushInitialList([]);
    await fixture.whenStable();

    component.selectedFile = makeFakeFile('mon rapport.pdf', [1]);

    const uploadPromise = component.uploadSelectedFile();
    await flushMicrotasks();

    const uploadReq = httpMock.expectOne(
      `${NODE_A}/files/mon%20rapport.pdf`
    );
    uploadReq.flush('OK');
    await flushMicrotasks();

    const refresh = httpMock.expectOne(`${NODE_A}/files`);
    refresh.flush([]);

    await uploadPromise;
  });

  it('télécharge un fichier local en GET avec responseType blob', async () => {
    fixture.detectChanges();
    flushInitialList(['rapport.txt']);
    await fixture.whenStable();

    spyOn<any>(component, 'triggerBrowserDownload');

    const downloadPromise = component.downloadFile('rapport.txt');

    const req = httpMock.expectOne(`${NODE_A}/files/rapport.txt`);
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['payload']));

    await downloadPromise;

    expect((component as any).triggerBrowserDownload).toHaveBeenCalled();
    expect(component.messageTone).toBe('success');
  });

  it('utilise le champ downloadName quand aucun nom n’est passé', async () => {
    fixture.detectChanges();
    flushInitialList([]);
    await fixture.whenStable();

    spyOn<any>(component, 'triggerBrowserDownload');
    component.downloadName = 'recherche.txt';

    const downloadPromise = component.downloadFile();

    const req = httpMock.expectOne(`${NODE_A}/files/recherche.txt`);
    req.flush(new Blob(['x']));

    await downloadPromise;
    expect(component.messageTone).toBe('success');
  });

  it('affiche les fichiers locaux dans le DOM', async () => {
    fixture.detectChanges();
    flushInitialList(['a.txt', 'b.txt']);
    await fixture.whenStable();
    fixture.detectChanges();

    const items = fixture.debugElement.queryAll(
      By.css('[data-testid="local-file-item"]')
    );
    expect(items.length).toBe(2);
    expect(items[0].nativeElement.getAttribute('data-filename')).toBe('a.txt');
  });

  // ---------------------------------------------------------------------------
  // Scénarios non passants
  // ---------------------------------------------------------------------------

  it('affiche une erreur quand la liste locale échoue', async () => {
    fixture.detectChanges();
    const req = httpMock.expectOne(`${NODE_A}/files`);
    req.flush('boom', { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(component.localFiles).toEqual([]);
    expect(component.messageTone).toBe('error');
    expect(component.message).toContain('Impossible de charger la liste locale');
  });

  it('refuse l’upload sans fichier sélectionné', async () => {
    fixture.detectChanges();
    flushInitialList([]);
    await fixture.whenStable();

    component.selectedFile = null;
    await component.uploadSelectedFile();

    httpMock.expectNone(`${NODE_A}/files/`);
    expect(component.messageTone).toBe('error');
    expect(component.message).toContain('Choisis un fichier');
  });

  it('remonte une erreur HTTP en cas d’upload refusé par le backend', async () => {
    fixture.detectChanges();
    flushInitialList([]);
    await fixture.whenStable();

    component.selectedFile = makeFakeFile('a/b.txt', [1]);
    const uploadPromise = component.uploadSelectedFile();
    await flushMicrotasks();

    const req = httpMock.expectOne(`${NODE_A}/files/a%2Fb.txt`);
    req.flush('Invalid filename', { status: 400, statusText: 'Bad Request' });

    await uploadPromise;

    expect(component.messageTone).toBe('error');
    expect(component.message).toContain('Échec de l’upload');
    expect(component.message).toContain('Invalid filename');
  });

  it('refuse la recherche distribuée si le champ est vide', async () => {
    fixture.detectChanges();
    flushInitialList([]);
    await fixture.whenStable();

    component.downloadName = '   ';
    await component.downloadFile();

    httpMock.expectNone((req) => req.url.includes(`${NODE_A}/files/`));
    expect(component.messageTone).toBe('error');
    expect(component.message).toContain('Indique un nom de fichier');
  });

  it('affiche une erreur quand le téléchargement renvoie 404', async () => {
    fixture.detectChanges();
    flushInitialList([]);
    await fixture.whenStable();

    spyOn<any>(component, 'triggerBrowserDownload');
    const downloadPromise = component.downloadFile('inconnu.txt');

    const req = httpMock.expectOne(`${NODE_A}/files/inconnu.txt`);
    req.flush(new Blob(['not found']), { status: 404, statusText: 'Not Found' });

    await downloadPromise;

    expect((component as any).triggerBrowserDownload).not.toHaveBeenCalled();
    expect(component.messageTone).toBe('error');
    expect(component.message).toContain('Téléchargement impossible');
  });

  it('marque loading=false même quand le refresh échoue', async () => {
    fixture.detectChanges();
    const req = httpMock.expectOne(`${NODE_A}/files`);
    req.error(new ProgressEvent('error'));
    await fixture.whenStable();

    expect(component.loading).toBeFalse();
  });

  // ---------------------------------------------------------------------------
  // Suppression
  // ---------------------------------------------------------------------------

  it('supprime un fichier après confirmation et rafraîchit', async () => {
    fixture.detectChanges();
    flushInitialList(['demo.txt']);
    await fixture.whenStable();

    spyOn<any>(component, 'confirmDeletion').and.returnValue(true);
    const deletePromise = component.deleteFile('demo.txt');
    await flushMicrotasks();

    const req = httpMock.expectOne(`${NODE_A}/files/demo.txt`);
    expect(req.request.method).toBe('DELETE');
    req.flush('OK');
    await flushMicrotasks();

    const refresh = httpMock.expectOne(`${NODE_A}/files`);
    refresh.flush([]);
    await deletePromise;

    expect(component.localFiles).toEqual([]);
  });

  it('annule la suppression si l’utilisateur refuse la confirmation', async () => {
    fixture.detectChanges();
    flushInitialList(['demo.txt']);
    await fixture.whenStable();

    spyOn<any>(component, 'confirmDeletion').and.returnValue(false);
    await component.deleteFile('demo.txt');

    httpMock.expectNone((req) => req.method === 'DELETE');
  });

  it('affiche une erreur quand la suppression échoue côté serveur', async () => {
    fixture.detectChanges();
    flushInitialList(['demo.txt']);
    await fixture.whenStable();

    spyOn<any>(component, 'confirmDeletion').and.returnValue(true);
    const deletePromise = component.deleteFile('demo.txt');
    await flushMicrotasks();

    const req = httpMock.expectOne(`${NODE_A}/files/demo.txt`);
    req.flush('boom', { status: 500, statusText: 'Server Error' });
    await deletePromise;

    expect(component.messageTone).toBe('error');
    expect(component.message).toContain('Suppression impossible');
  });

  // ---------------------------------------------------------------------------
  // Aperçu
  // ---------------------------------------------------------------------------

  it('ouvre l’aperçu en mode texte pour un .txt', async () => {
    fixture.detectChanges();
    flushInitialList(['notes.txt']);
    await fixture.whenStable();

    const previewPromise = component.previewFile('notes.txt');
    const req = httpMock.expectOne(`${NODE_A}/files/notes.txt`);
    req.flush(new Blob(['Hello world']));
    await previewPromise;

    expect(component.preview.open).toBeTrue();
    expect(component.preview.kind).toBe('text');
    expect(component.preview.text).toBe('Hello world');
    expect(component.preview.blobUrl).toBeNull();
  });

  it('ouvre l’aperçu en mode image et crée un blob URL', async () => {
    fixture.detectChanges();
    flushInitialList(['photo.png']);
    await fixture.whenStable();

    const createSpy = spyOn(URL, 'createObjectURL').and.returnValue('blob:fake');
    const previewPromise = component.previewFile('photo.png');
    const req = httpMock.expectOne(`${NODE_A}/files/photo.png`);
    req.flush(new Blob([new Uint8Array([0])]));
    await previewPromise;

    expect(component.preview.open).toBeTrue();
    expect(component.preview.kind).toBe('image');
    expect(component.preview.blobUrl).toBe('blob:fake');
    expect(createSpy).toHaveBeenCalled();
  });

  it('classe les fichiers binaires inconnus comme non prévisualisables', async () => {
    fixture.detectChanges();
    flushInitialList(['archive.zip']);
    await fixture.whenStable();

    spyOn(URL, 'createObjectURL').and.returnValue('blob:fake');
    const previewPromise = component.previewFile('archive.zip');
    const req = httpMock.expectOne(`${NODE_A}/files/archive.zip`);
    req.flush(new Blob([new Uint8Array([1, 2, 3])]));
    await previewPromise;

    expect(component.preview.kind).toBe('binary');
  });

  it('relâche le blob URL quand on ferme l’aperçu', async () => {
    fixture.detectChanges();
    flushInitialList(['photo.png']);
    await fixture.whenStable();

    spyOn(URL, 'createObjectURL').and.returnValue('blob:fake');
    const revokeSpy = spyOn(URL, 'revokeObjectURL');
    const previewPromise = component.previewFile('photo.png');
    const req = httpMock.expectOne(`${NODE_A}/files/photo.png`);
    req.flush(new Blob([new Uint8Array([0])]));
    await previewPromise;

    component.closePreview();

    expect(component.preview.open).toBeFalse();
    expect(revokeSpy).toHaveBeenCalledWith('blob:fake');
  });

  it('affiche une erreur si l’aperçu retourne 404', async () => {
    fixture.detectChanges();
    flushInitialList([]);
    await fixture.whenStable();

    const previewPromise = component.previewFile('inconnu.txt');
    const req = httpMock.expectOne(`${NODE_A}/files/inconnu.txt`);
    req.flush(new Blob(['nope']), { status: 404, statusText: 'Not Found' });
    await previewPromise;

    expect(component.preview.open).toBeFalse();
    expect(component.messageTone).toBe('error');
    expect(component.message).toContain('Aperçu impossible');
  });
});
