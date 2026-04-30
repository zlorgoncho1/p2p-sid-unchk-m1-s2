# Système P2P avec réplication

Projet d’étude réalisé dans le cadre du **Master IL** pour le cours **Systèmes d’Information Distribués** à l’**Université Numérique Cheikh Hamidou Kane (UNCHK)**.

La documentation du dépôt est volontairement recentrée sur ce README afin de garder un repository propre, lisible et directement exploitable.

## Auteur

- **Papa Matar Diop**
- **INE** : `N00007620201`
- **Email** : `papamatar.diop@unchk.edu.sn`
- **LinkedIn** : <https://www.linkedin.com/in/zlorg/>

## Objectif du projet

Ce projet implémente un système de partage de fichiers en architecture **peer-to-peer** avec :

- réplication automatique des fichiers ;
- recherche distribuée entre nœuds ;
- tolérance aux pannes simple ;
- interface web de démonstration ;
- orchestration complète avec Docker Compose.

Chaque nœud exécute la même application Spring Boot, possède son propre stockage local et connaît une liste statique de voisins.

## Architecture (UML)

### Déploiement (Docker Compose)

Vue **déploiement** : conteneurs sur la machine hôte, ports publiés vers le navigateur, et échanges HTTP entre pairs sur le réseau Docker (`node-a:8080`, etc.).

![Diagramme de déploiement Docker](docs/generated/deployment-docker.png)

### Composants (vue logique par nœud)

Vue **composants** : interface Angular, façade REST Spring Boot, service fichier, client HTTP vers les voisins, stockage local.

![Diagramme de composants](docs/generated/component-system.png)

## Structure du dépôt

- `p2p-node/` : backend Spring Boot d’un nœud P2P
- `p2p-ui/` : interface Angular de démonstration
- `e2e/` : scénarios Playwright de bout en bout
- `docs/generated/` : figures d’architecture (PNG) affichées dans ce README
- `docker-compose.yml` : lancement des `3` nœuds et de l’interface
- `package.json` : outillage Playwright au niveau racine

## Stack technique

- Java `17`
- Spring Boot `3`
- Angular `19`
- Docker Compose
- Playwright

## Lancement rapide

### Prérequis

- Docker
- Docker Compose
- Node.js et npm uniquement si vous souhaitez exécuter les tests end-to-end

### Démarrer la plateforme

```bash
docker compose up --build
```

Services exposés :

- `http://localhost:5100` : Node A
- `http://localhost:5001` : Node B
- `http://localhost:5002` : Node C
- `http://localhost:4200` : interface Angular

Le port `5100` est utilisé pour `Node A` afin d’éviter un conflit local fréquent avec `5000`.

## Interface Angular

Pour chaque fichier listé sur le nœud sélectionné, l'UI propose trois actions :

- **Voir** : ouvre une modale d'aperçu (image, PDF, texte ou message générique pour les binaires) sans déclencher de téléchargement.
- **Télécharger** : récupère le fichier (recherche locale puis pairs si nécessaire).
- **Supprimer** : suppression confirmée par l'utilisateur, propagée automatiquement aux voisins via l'API.

Après un upload réussi, le sélecteur de fichier est automatiquement réinitialisé.

## Fonctionnement de l’API REST

- `POST /files/{filename}` : upload binaire brut
- `GET /files/{filename}` : téléchargement distribué
- `GET /files/internal/{filename}` : lecture locale uniquement
- `GET /files` : liste des fichiers locaux
- `DELETE /files/{filename}` : suppression locale et propagation aux pairs

Le header interne `X-Replicated: true` est utilisé entre nœuds pour éviter les boucles de réplication et de suppression. En réception avec ce header, le nœud effectue uniquement l'opération locale et n'appelle pas ses propres voisins. Une `DELETE` initiale renvoie `404` si le fichier n'a été retrouvé ni localement ni sur un pair (best-effort : un voisin indisponible n'interrompt pas la propagation).

Le nom de fichier doit être URL-encodé. Sont rejetés : nom vide, longueur supérieure à `255`, séparateurs `/` et `\`, octet NUL, caractères de contrôle, ainsi que `.` et `..`.

### Séquence — upload et réplication

![Séquence upload et réplication](docs/generated/sequence-upload-replicate.png)

### Séquence — téléchargement distribué

Le nœud sollicité sert le fichier s’il est en stockage local ; sinon il interroge les voisins via `GET /files/internal/{filename}` (pas de récursion de propagation sur le `GET /files` public).

![Séquence téléchargement distribué](docs/generated/sequence-download-peer.png)

### Séquence — suppression propagée

Une `DELETE` initiale supprime d'abord la copie locale puis appelle `DELETE /files/{filename}` avec `X-Replicated: true` sur chaque voisin (les pairs ne re-propagent pas).

![Séquence suppression propagée](docs/generated/sequence-delete-propagate.png)

## Vérification rapide

```bash
curl -X POST http://localhost:5100/files/demo.txt \
  -H "Content-Type: application/octet-stream" \
  --data-binary "Bonjour P2P"

curl http://localhost:5100/files
curl http://localhost:5001/files
curl http://localhost:5002/files

curl http://localhost:5001/files/demo.txt --output demo.txt

curl -X DELETE http://localhost:5100/files/demo.txt
```

## Démonstration de la tolérance aux pannes

```bash
docker compose stop node-b
curl http://localhost:5002/files/demo.txt --output demo-from-node-c.txt
docker compose start node-b
```

### Séquence (variantes)

Après réplication, un fichier peut être lu depuis un nœud alors qu’un autre est arrêté ; si le fichier est absent localement, la recherche sur les pairs peut ignorer un voisin indisponible et poursuivre vers le suivant.

![Séquence tolérance aux pannes](docs/generated/sequence-fault-tolerance.png)

## Tests

### Backend

```bash
cd p2p-node
mvn test
```

### Frontend

```bash
cd p2p-ui
npm install
npm run test:ci
```

### End-to-end

```bash
npm install
npm run e2e:install
npm run e2e:test
```

La suite Playwright démarre une pile Docker isolée sur :

- `4300` pour l’interface
- `5500` pour Node A
- `5501` pour Node B
- `5502` pour Node C

## Ce que la plateforme offre

- **Dépôt et réplication** : tout fichier envoyé à un nœud est stocké localement et répliqué automatiquement vers les pairs configurés.
- **Lecture distribuée** : chaque nœud peut servir un fichier présent chez lui ou le récupérer sur un voisin lorsqu’il n’est pas en stockage local.
- **Prévisualisation dans l’interface** : l’UI Angular propose un aperçu pour les images, les PDF et le texte, sans imposer de téléchargement.
- **Suppression propagée** : une suppression initiée sur un nœud retire la copie locale et se propage aux autres nœuds qui détiennent le fichier.
- **Service malgré l’indisponibilité d’un pair** : tant qu’au moins une copie subsiste sur un nœud joignable, le fichier reste accessible même si un autre pair est arrêté.
