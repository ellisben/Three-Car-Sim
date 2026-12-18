# Three.js Car Simulator

A three.js driving simulator featuring a custom city map, bespoke driving mechanics and a classic car model.
Built for Creative Computing XR Design project.


![Three Car Sim Thumbnail](car.png)

**Live page:** https://ellisben.github.io/Three-Car-Sim/

## How it works

- Loads the custom city, buildings, car and wheel models using Three.js GLTFLoader.
- Builds the driving environment with an road surface, HDR sky, fog and dynamic shadows.
- Uses Cannon.js physics for the car and building collisions, with the ground level detected automatically.
- Supports acceleration, reversing, steering and a speed boost using the WASD and Shift keys.
- Rotates the wheels and detects crashes when the car impacts a building or obstacle.
- Switches between an orbit view and a camera that smoothly follows the car using the C key.

## Play it

```
Load the live page or live view index.html
Press the C key
```

## Built with

Three.js, Cannon-es, JavaScript, HTML, CSS, Vite

## Links

- Three.js: https://threejs.org/
- Cannon-es: https://github.com/pmndrs/cannon-es
- Vite: https://vite.dev/

## Documentation

[Download the PDF](ThreeCarSim.pdf)   