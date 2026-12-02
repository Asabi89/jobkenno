# Évaluation d’un prompt de lecture de CV

Deux variantes ont été envoyées à DeepSeek Flash avec les mêmes dix extraits fictifs. L’[énoncé des cas et les deux prompts exacts](evaluation-prompt.json) ont été définis avant l’appel. Le modèle a reçu les identifiants et extraits, et les catégories attendues sont restées dans le programme de notation.

Les deux appels utilisaient le mode JSON et la température zéro. Le barème donne un point par catégorie exacte après normalisation de la casse et des accents. Une réponse manquante vaut zéro.

| Cas | Attendu | V1 | V2 |
|---|---|---|---|
| P01 | formation | formation | formation |
| P02 | expérience | expérience | expérience |
| P03 | expérience | expérience | expérience |
| P04 | formation | formation | formation |
| P05 | autre | autre | autre |
| P06 | expérience | expérience | expérience |
| P07 | autre | autre | autre |
| P08 | expérience | expérience | expérience |
| P09 | formation | formation | formation |
| P10 | expérience | expérience | expérience |
| **Total** | **10** | **10** | **10** |

La version 2 explicite les catégories et le format attendu. **Aucun gain de classement n’a été observé sur ce jeu.** Les extraits sont courts et le test comporte un seul passage par variante. Il ne couvre ni l’OCR ni la lecture d’un CV complet.
