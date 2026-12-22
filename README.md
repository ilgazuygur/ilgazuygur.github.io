# ilgazuygur.github.io

My personal website: who I am, what I've built and where to find the code.

**Live site:** https://ilgazuygur.github.io/

## The robot on the home page

The car at the top of the page isn't a recorded animation. It runs `policy_final.json`, the trained PPO model from our [Duckietown robot](https://github.com/ilgazuygur/Advanced-AI/tree/main/Duckietown), directly in the browser. Three simulated distance sensors feed the network 20 times a second, and the network picks one of five drive commands. The motor model is a simplified version of our training simulator.

My name and the intro text count as obstacles, and visitors can click the mat to add their own.

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `style.css` | Colors, type and layout |
| `field.js` | Robot simulation, sensors and drawing |
| `policy.js` | The trained model's weights |
| `404.html` | Sends old AP CSA links to their new address |
| `assets/` | Photos, icon and the Archivo font |

There's no build step and no dependency. GitHub Pages serves the files as they are.

## Run it locally

```bash
python3 -m http.server
```

Then open http://localhost:8000.

## Class sites

| Class | Site |
|---|---|
| Advanced AI Concepts | https://ilgazuygur.github.io/Advanced-AI/ |
| Digital Fabrication | https://ilgazuygur.github.io/Digital-Fabrication/ |
| Fab Academy | https://ilgazuygur.github.io/Digital-Fabrication/fab-academy/ |
| AP Computer Science A | https://ilgazuygur.github.io/CSA/ |

## Credits

The robot project belongs to Doruk Ersoy and Ilgaz Uygur. The Archivo typeface is by Omnibus-Type, under the SIL Open Font License.
