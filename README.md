# 2D Games

A collection of small browser games built with **HTML5 Canvas and vanilla JavaScript** (ES modules). No frameworks, no game engine, and no image files: every sprite is drawn with canvas shapes.

## Games

| Game | Genre | Description |
| --- | --- | --- |
| [Village Messenger](village-messenger/) (G0140) | Top-down adventure / route planning | Pick up letters at the Post Office, deliver them to the right houses, and get graded on how close your route is to the shortest possible one. Two levels: a tutorial and a hard level with a flooded river, mud, patrolling dogs and a timer. |

## Running a game

The games use ES modules, so they must be served over HTTP (opening `index.html` directly from disk will not load the scripts). From the repository root:

```
python -m http.server 8000
```

Then open the game's folder in your browser, for example http://localhost:8000/village-messenger/

Any static file server works, such as `npx serve .`

## Repository layout

```
2d-games/
├── README.md               this file
├── .gitignore
└── village-messenger/      one folder per game
    ├── index.html
    ├── README.md           controls, rules and code map for the game
    ├── css/
    └── js/
```

Each game folder is self-contained: its own `index.html`, styles, scripts and README.
