# Analyse d'échecs

Importe tes parties depuis l'API publique de chess.com et les analyse avec Stockfish 19, dans ton navigateur.

## Lancer le site

1. Installe [Node.js](https://nodejs.org) (version 18 ou plus).
2. Ouvre un terminal dans ce dossier et lance :

```
npm start
```

3. Ouvre http://localhost:3000

Ouvrir `index.html` en double-cliquant ne marche pas : le navigateur bloque alors les modules et le moteur.

## Moteur complet (facultatif)

La version légère de Stockfish est incluse. Pour ajouter la version complète (réseau d'environ 95 Mo, plus précise et plus lente) :

```
npm run moteur-complet
npm start
```

Elle apparaît ensuite dans le menu « Moteur ».

## Mettre en ligne

Le dossier `public/` est un site statique : dépose-le tel quel sur Netlify, Cloudflare Pages ou GitHub Pages. Tout le calcul se fait chez le visiteur. Seule la version légère y est disponible.

## Comment les coups sont classés

L'évaluation de Stockfish est convertie en points attendus (0 = perdu, 1 = gagné) avec la formule publiée par Lichess. La perte de points donne la catégorie, avec les seuils publiés par chess.com :

| Perte | Catégorie |
| --- | --- |
| 0 | Meilleur |
| jusqu'à 0,02 | Excellent |
| jusqu'à 0,05 | Bon |
| jusqu'à 0,10 | Imprécision |
| jusqu'à 0,20 | Erreur |
| plus de 0,20 | Gaffe |

- **Brillant** : sacrifice de pièce, meilleur coup ou presque, sans être perdant après ni déjà totalement gagnant avant.
- **Très bon** : seul coup qui garde ou change l'issue.
- **Occasion manquée** : l'adversaire vient de se tromper et tu laisses passer une position gagnante.
- **Théorie** : position présente dans la base d'ouvertures.

La précision suit la méthode publique de Lichess. Celle de chess.com n'est pas publique, et ses seuils varient selon le classement du joueur : les chiffres seront donc proches, mais pas identiques.

Les réglages sont dans `classify()` (`public/js/analysis.js`).

## Fichiers

- `server.js` : serveur local
- `public/js/chesscom.js` : API chess.com
- `public/js/engine.js` : pilotage de Stockfish
- `public/js/analysis.js` : classement, précision, commentaires
- `public/js/board.js` : échiquier
- `public/js/app.js` : interface

## Licences

Projet sous GPL v3 (voir `LICENSE`), car il inclut Stockfish. Si tu publies le site, tu dois donc rendre son code source disponible sous la même licence.

- [Stockfish.js](https://github.com/nmrugg/stockfish.js) : GPL v3
- [chess.js](https://github.com/jhlywa/chess.js) : BSD 2 clauses
- Pièces « cburnett » de Colin M. L. Burnett, via [Lichess](https://github.com/lichess-org/lila) : GPL v2 ou plus
- [Ouvertures Lichess](https://github.com/lichess-org/chess-openings) : CC0
- Police Familjen Grotesk : SIL OFL 1.1

Projet indépendant, sans lien avec chess.com.
