# Analyse d'échecs

Importe tes parties depuis l'API publique de chess.com et les analyse avec Stockfish 19, dans ton navigateur. Site statique, sans serveur ni inscription.

## Fonctions

- Bilan : précision, classement des coups, précision par phase, temps par coup
- Revue guidée, moments clés, « Rejoue tes erreurs »
- Analyse libre avec Stockfish en direct (3 lignes)
- Liste des parties avec la précision de celles déjà analysées (mémorisée dans le navigateur)
- Réglages : taille du plateau, thèmes, pièces, sons, vitesse, méthode de précision, profondeur

Raccourcis : flèches pour naviguer, Espace pour la lecture, F pour retourner le plateau, clic droit pour dessiner.

## Lancer en local

`npx serve` dans ce dossier, ou l'extension Live Server de VS Code. Ouvrir `index.html` directement ne marche pas.

## Classement des coups

L'évaluation est convertie en points attendus (formule publiée par Lichess), puis comparée aux seuils publiés par chess.com : 0,02 / 0,05 / 0,10 / 0,20. La précision « équilibrée » suit la méthode de Lichess. Les résultats sont proches de ceux de chess.com, sans être identiques.

## Fichiers

- `js/app.js` navigation et réglages, `js/home.js` accueil, `js/review.js` page d'analyse
- `js/analysis.js` calculs, `js/engine.js` Stockfish, `js/chesscom.js` API, `js/cache.js` mémoire
- `js/board.js` plateau, `js/ui.js` icônes, sons et réglages

## Licences

Projet sous GPL v3 (voir `LICENSE`), car il inclut Stockfish.

- [Stockfish.js](https://github.com/nmrugg/stockfish.js) : GPL v3
- [chess.js](https://github.com/jhlywa/chess.js) : BSD 2 clauses
- Pièces, via [Lichess](https://github.com/lichess-org/lila) : cburnett (Colin M.L. Burnett, GPL v2+), merida (Armando Hernandez Marroquin, GPL v2+), chessnut (Alexis Luengas, Apache 2.0), mpchess (Maxime Chupin, GPL v3+), fantasy (Maurizio Monge, MIT), rhosgfx (RhosGFX, CC0)
- [Ouvertures Lichess](https://github.com/lichess-org/chess-openings) : CC0
- Police Familjen Grotesk : SIL OFL 1.1

Projet indépendant, sans lien avec chess.com.
