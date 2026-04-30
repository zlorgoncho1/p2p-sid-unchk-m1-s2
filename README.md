# Système P2P avec réplication

Projet d’étude réalisé dans le cadre du **Master IL** pour le cours **Systèmes d’Information Distribués** à l’**Université Numérique Cheikh Hamidou Kane (UNCHK)**.

La documentation du dépôt est volontairement recentrée sur ce README afin de garder un repository propre, lisible et directement exploitable.

## Auteur

- **Papa Matar Diop**
- **INE** : `N00007620201`
- **Email** : `papamatar.diop@unchk.edu.sn`
- **Téléphone** : `+221 76 900 19 42`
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

## Fonctionnement de l’API REST

- `POST /files/{filename}` : upload binaire brut
- `GET /files/{filename}` : téléchargement distribué
- `GET /files/internal/{filename}` : lecture locale uniquement
- `GET /files` : liste des fichiers locaux

Le header interne `X-Replicated: true` est utilisé entre nœuds pour éviter les boucles de réplication.

Le nom de fichier doit être URL-encodé. Sont rejetés : nom vide, longueur supérieure à `255`, séparateurs `/` et `\`, octet NUL, caractères de contrôle, ainsi que `.` et `..`.

### Séquence — upload et réplication

![Séquence upload et réplication](docs/generated/sequence-upload-replicate.png)

### Séquence — téléchargement distribué

Le nœud sollicité sert le fichier s’il est en stockage local ; sinon il interroge les voisins via `GET /files/internal/{filename}` (pas de récursion de propagation sur le `GET /files` public).

![Séquence téléchargement distribué](docs/generated/sequence-download-peer.png)

## Vérification rapide

```bash
curl -X POST http://localhost:5100/files/demo.txt \
  -H "Content-Type: application/octet-stream" \
  --data-binary "Bonjour P2P"

curl http://localhost:5100/files
curl http://localhost:5001/files
curl http://localhost:5002/files

curl http://localhost:5001/files/demo.txt --output demo.txt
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

## Résultat attendu

Le système doit permettre :

- d’uploader un fichier sur un nœud ;
- de répliquer automatiquement ce fichier sur les autres peers ;
- de retrouver un fichier depuis un autre nœud ;
- de continuer à servir un fichier même si un peer est arrêté.
