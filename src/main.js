// ------------ IMPORTING MODULES --------------------------------------------------------------
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadModel } from './components/modelLoader.js';
import { OrbitControls } from './components/orbitControls.js';
import { createEnvironment } from './components/createEnvironment.js';
import { createLoadingManager } from './components/loadingScreen.js';
import { createUIMenu } from './components/uiMenu.js';
import {
    createPhysicsWorld,
    CannonDebugger,
    GROUPS,
} from './components/physics.js';

// ------------ GLOBALS -------------------------------------------------------------------------

// ----- CAMERA -----
var camera;
const CAM_INITIAL_POS = { x: 0, y: 0, z: 0 };
const CAM_OFFSET      = { x: 5, y: 2.5, z: 0 }; 
const CAM_LAG         = 0.1;                      
const CAM_FOV         = 45;
const CAM_NEAR        = 0.1;
const CAM_FAR         = 300; 

// ----- RENDERER -----
var renderer;
const RND_ENABLE_SHADOWS = true;

// ----- ENVIRONMENT -----
const hdrPath = "public/hdr/sky.hdr";
const texName  = "asphalt_02";
const texturePaths = {
    diffuseMap:  `public/textures/floor/${texName}/${texName}_diff.jpg`,
    aoMap:       `public/textures/floor/${texName}/${texName}_ao.jpg`,
    armMap:      `public/textures/floor/${texName}/${texName}_arm.jpg`,
    normalMap:   `public/textures/floor/${texName}/${texName}_nor.jpg`,
    roughnessMap:`public/textures/floor/${texName}/${texName}_rough.jpg`,
};
const ENV_OPTIONS = {
    textureRepeat:    1,
    textureRotations: 'aligned',
    singlePlane:      true,  
};

// ---------------- I WILL ADD AUDIO IN A FUTURE VERSION ----------------------------

// const listener = new THREE.AudioListener();
// camera.add(listener);
// const audioLoader = new THREE.AudioLoader();
// audioLoader.load('path/to/sound.mp3', (buffer) => { ... });

// ---------------- GAME MAP SETTINGS --------------------------------------------------

const MAP_SCALE  = 1;
const MAP_OFFSET = { x: 0, y: 0.2, z: 0 };

var cityVisual = null; 
var mapBody    = null;

// ----------------- CAR & GAMEPLAY --------------------------------------------------
var car;

var wheelPivots = []; 
var wheelMeshes = [];

var carVelocityX = 0;
var carVelocityZ = 0;

// --------------- CAR SPEED/ACCELERATION SETTINGS ----------------------------------------
var carSpeed = 0;
const MAX_SPEED     = 0.55;
const BOOST_SPEED   = 0.6;
const REVERSE_SPEED = 0.06;
const ACCELERATION  = 0.0004;
const BOOST_ACCEL   = 0.0008;
const DECELERATION  = 0.001;

// -------------- CRASH SETTINGS ------------------------------------------------------

const CRASH_THRESHOLD = 0.05;  // (minimum carSpeed before crash detection kicks in)
const CRASH_VEL_DIFF  = 2.0;   // (gap that triggers a crash)
var _intendedVelX = 0;   
var _intendedVelZ = 0;

// -------------- FURTHER CAR SETTINGS --------------------------------------------------
const CAR_BODY_HEIGHT          = 0.2;
const CAR_WHEEL_RADIUS         = 0.15;
const CAR_WHEEL_ROTATION_FRONT = Math.PI / 6;

var currentSteeringAngle = 0;
const MAX_STEER_ANGLE    = Math.PI / 6; // max steering angle for the front wheels 
const STEER_SPEED        = 0.05;
const STEER_RETURN_SPEED = 0.08;

// -------------- LIGHTING ----------------------------------------------------------------
const AMBIENT_LIGHT_COLOR  = 0x404040;
const SHADOW_MAP_SIZE      = 1024;
const DIR_LIGHT_DATA = {
    color:     0xffffff,
    intensity: 5.5,
    position:  [-2.5, 10, -2.5], 
    shadowCamSize: 40,         
};

// ------------- SCENE CONTROLS ------------------------------------------------------------
var scene;
var orbitControls;
var keys             = {};
var useOrbitControls = true;

// ------------- CAR PHYSICS ------------------------------------------------------------------
var physicsWorld;
var carPhysicsBody;
var cannonDebugger    = null;

const CAR_BOX_HX      = 1.4; // half-length of the car box collider
const CAR_BOX_HY      = 0.35; 
const CAR_BOX_HZ      = 0.75; 
const CAR_BOX_Y_OFFSET = 0.5; 

const clock = new THREE.Clock();

// ------------ FIND GROUND LEVEL ---------------------------------------------------------

function findGroundY(x, z) {
    if (!cityVisual) return 0;
    const ray = new THREE.Raycaster(
        new THREE.Vector3(x, 1000, z),
        new THREE.Vector3(0, -1, 0),
    );
    const hits = ray.intersectObject(cityVisual, true);
    return hits.length > 0 ? hits[0].point.y : 0;
}

// ------------- PHYSICS SETUP ----------------------------------------------------------------
function initPhysics() {
    const { world } = createPhysicsWorld({ gravity: -9.82, iterations: 5 });
    physicsWorld = world;

    carPhysicsBody = new CANNON.Body({
        mass: 150,
        linearDamping:  0.0,
        angularDamping: 1.0,
        collisionFilterGroup: GROUPS.CAR,
        collisionFilterMask:  GROUPS.MAP,  // GROUND removed — Y is locked manually, ground plane was causing false crash triggers
    });
    carPhysicsBody.addShape(new CANNON.Box(new CANNON.Vec3(CAR_BOX_HX, CAR_BOX_HY, CAR_BOX_HZ)));
    carPhysicsBody.position.set(0, CAR_BOX_HY + CAR_BOX_Y_OFFSET, 0);
    physicsWorld.addBody(carPhysicsBody);
}

// ------------- CITY MAP ------------------------------------------------------------
async function spawnMap(scene, manager) {
    return new Promise((resolve) => {
        const loader = new GLTFLoader(manager);
        loader.load('public/models/city.glb', (gltf) => {
            const cityScene = gltf.scene;

            cityScene.scale.setScalar(MAP_SCALE);
            cityScene.position.set(MAP_OFFSET.x, MAP_OFFSET.y, MAP_OFFSET.z);
            cityScene.updateMatrixWorld(true);

            cityScene.traverse((node) => {
                if (node.isMesh) {
                    node.castShadow    = true;
                    node.receiveShadow = true;
                    node.matrixAutoUpdate = false;
                    node.updateMatrix();
                }
            });

            scene.add(cityScene);
            cityVisual = cityScene; 

            resolve();
        }, undefined, (err) => {
            resolve();
        });
    });
}

// ---- COLLISIONS (BUILDINGS.GLB) -------------------------------------------------------------

async function spawnBuildingColliders(manager) {
    return new Promise((resolve) => {
        const loader = new GLTFLoader(manager);
        loader.load('public/models/buildings.glb', (gltf) => {
            const root = gltf.scene;
            root.scale.setScalar(MAP_SCALE);
            root.position.set(MAP_OFFSET.x, MAP_OFFSET.y, MAP_OFFSET.z); // align with visual map
            root.updateMatrixWorld(true);

            const box3 = new THREE.Box3();
            let count = 0;

            root.traverse((node) => {
                if (!node.isMesh) return;

                box3.setFromObject(node);
                const size   = new THREE.Vector3(); 
                const center = new THREE.Vector3();
                box3.getSize(size);
                box3.getCenter(center);

                if (size.x < 0.01 || size.y < 0.01 || size.z < 0.01) return; // skip colliders that cause physics instability

                const body = new CANNON.Body({
                    type: CANNON.Body.STATIC,
                    collisionFilterGroup: GROUPS.MAP,
                    collisionFilterMask:  GROUPS.CAR | GROUPS.OBJECT,
                });
                body.addShape(new CANNON.Box(new CANNON.Vec3(size.x / 2, size.y / 2, size.z / 2)));
                body.position.set(center.x, center.y, center.z);
                physicsWorld.addBody(body);
                count++;
            });

            resolve();
        }, undefined, (err) => {
            resolve();
        });
    });
}

// ------------- CAR BODY & WHEELS MESH ------------------------------------------------------------
function drawCar(scene, manager) {
    car = new THREE.Group();
    const loader = new GLTFLoader(manager);

    loader.load('public/models/car.glb', (gltf) => {
        const carModel = gltf.scene;
        carModel.scale.set(0.015, 0.015, 0.015);
        carModel.rotation.y = Math.PI;
        carModel.position.y = 0.2;
        carModel.traverse((node) => { if (node.isMesh) node.castShadow = true; });
        car.add(carModel);
    });

    const rotationFix = new THREE.Quaternion();
    rotationFix.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));

    loader.load('public/models/wheel.glb', (gltf) => {
        const wheelTemplate = gltf.scene.children[0];
        wheelTemplate.scale.set(0.015, 0.015, 0.015);
        wheelTemplate.rotation.x = Math.PI;
        wheelTemplate.quaternion.multiply(rotationFix);

        const wheelPositions = [
            { x:  1.15, y: 0.5, z:  0.75 }, // Front Right
            { x:  1.15, y: 0.5, z: -0.75 }, // Front Left
            { x: -1.53,    y: 0.5, z:  0.75 }, // Rear  Right
            { x: -1.53,    y: 0.5, z: -0.75 }, // Rear  Left
        ];

        wheelPivots = [];
        wheelMeshes = [];

        for (let i = 0; i < 4; i++) {
            const pivot = new THREE.Group();
            pivot.position.set(wheelPositions[i].x, wheelPositions[i].y, wheelPositions[i].z);

            const mesh = wheelTemplate.clone();
            mesh.castShadow    = true;
            mesh.receiveShadow = false;
            mesh.position.set(0, 0, 0);

            pivot.add(mesh);
            car.add(pivot);

            wheelPivots.push(pivot);
            wheelMeshes.push(mesh);
        }
    });

    car.translateY(-0.5 + CAR_BODY_HEIGHT / 2 + CAR_WHEEL_RADIUS);
    scene.add(car);
}

// ------------- DIRECTIONAL LIGHTING ----------------------------------------------------------------
function addLights(scene) {
    const d = DIR_LIGHT_DATA;
    const dirLight = new THREE.DirectionalLight(d.color, d.intensity);
    dirLight.position.set(...d.position);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width  = SHADOW_MAP_SIZE;
    dirLight.shadow.mapSize.height = SHADOW_MAP_SIZE;
    dirLight.shadow.camera.near    = 0.5;
    dirLight.shadow.camera.far     = 500;
    const s = d.shadowCamSize;
    dirLight.shadow.camera.left   = -s;
    dirLight.shadow.camera.right  =  s;
    dirLight.shadow.camera.top    =  s;
    dirLight.shadow.camera.bottom = -s;
    scene.add(dirLight);

    scene.add(new THREE.AmbientLight(AMBIENT_LIGHT_COLOR));
}

// ------------ MAIN SETUP & ANIMATION LOOP ------------------------------------------------------

// ------------ OPTIMIZATION -------
async function setup() {
    const manager = createLoadingManager();
    createUIMenu();

    camera = new THREE.PerspectiveCamera(CAM_FOV, window.innerWidth / window.innerHeight, CAM_NEAR, CAM_FAR);
    camera.position.set(CAM_INITIAL_POS.x, CAM_INITIAL_POS.y, CAM_INITIAL_POS.z);

    const dpr = Math.min(window.devicePixelRatio, 2);
    renderer = new THREE.WebGLRenderer({
        antialias: dpr < 2,
        powerPreference: 'high-performance', // request the discrete GPU on dual-GPU machines
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(dpr); // cap at 2× — 3×/4× screens render 4–9× more pixels for no visible gain

    if (RND_ENABLE_SHADOWS) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type    = THREE.PCFShadowMap; // cheaper than PCFSoft, still looks good
    }

    document.body.appendChild(renderer.domElement);

    scene = new THREE.Scene();

// ----------- FOG FOR VIEWING DISTANCE -------------
    const FOG_COLOR   = 0x88aacc; 
    const FOG_DENSITY = 0.012;
    scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);

    await createEnvironment(scene, hdrPath, texturePaths, ENV_OPTIONS, null, manager);

    initPhysics();

    await spawnMap(scene, manager);
    await spawnBuildingColliders(manager);

    const spawnY = findGroundY(0, 0) + CAR_BOX_HY + CAR_BOX_Y_OFFSET;
    carPhysicsBody.position.set(100, spawnY, 0);
    car && car.position.setY(spawnY);

// --------------- CANNON DEBUGGER (UNCOMMENT TO ENABLE) --------------------------------------------------

    // cannonDebugger = new CannonDebugger(scene, physicsWorld, { color: 0x00ff00 });

    drawCar(scene, manager);
    addLights(scene);

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            clock.stop();
        } else {
            clock.start();
            requestAnimationFrame(animate);
        }
    });

    window.addEventListener('keydown', (e) => {
        keys[e.code] = true;
        if (e.code === 'KeyC') {
            useOrbitControls = !useOrbitControls;
        }
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });

    orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.target.set(0, 0.5, 0);

    animate();
}

// ------------- CAR CONTROL HELPERS ------------------------------------------------------------
function setSteeringAngle(angle) {
    if (wheelPivots.length === 0) return;
    wheelPivots[2].rotation.y = angle;
    wheelPivots[3].rotation.y = angle;
}

function updateWheelSpin() {
    if (wheelMeshes.length === 0) return;
    const spinSpeed = carSpeed * -4;
    for (const mesh of wheelMeshes) {
        mesh.rotation.y += spinSpeed;
    }
}

// ------------- CAMERA FOLLOW LOGIC ------------------------------------------------------------

const _camOffset  = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camUp      = new THREE.Vector3(0, 1, 0);

function updateCameraFollow() {
    _camOffset.set(CAM_OFFSET.x, CAM_OFFSET.y, CAM_OFFSET.z);
    _camOffset.applyAxisAngle(_camUp, car.rotation.y);

    _camDesired.set(
        car.position.x + _camOffset.x,
        car.position.y + _camOffset.y,
        car.position.z + _camOffset.z,
    );
    camera.position.lerp(_camDesired, CAM_LAG);
    camera.lookAt(car.position.x, car.position.y + 0.5, car.position.z);
}

// ------------- ANIMATION LOOP ------------------------------------------------------------
function animate() {
    if (document.hidden) return;

    clock.getDelta();

    const isBoosting       = keys['ShiftLeft'] && keys['KeyW'];
    const pressingForward  = keys['KeyW'];
    const pressingBackward = keys['KeyS'];

    // ------ BOOST/ACCELERATION LOGIC -------------------------------------------------------------
    if (isBoosting) {
        carSpeed += BOOST_ACCEL;
        if (carSpeed > BOOST_SPEED) carSpeed = BOOST_SPEED;

    } else if (pressingForward) {
        if (carSpeed < 0) {
            carSpeed += DECELERATION * 2;
            if (carSpeed > 0) carSpeed = 0;
        } else {
            carSpeed += ACCELERATION;
            if (carSpeed > MAX_SPEED) carSpeed = MAX_SPEED;
        }

    } else if (pressingBackward) {
        if (carSpeed > 0) {
            carSpeed -= DECELERATION * 2;
            if (carSpeed < 0) carSpeed = 0;
        } else {
            carSpeed -= ACCELERATION;
            if (carSpeed < -REVERSE_SPEED) carSpeed = -REVERSE_SPEED;
        }

    } else {
        if      (carSpeed > 0) { carSpeed -= DECELERATION; if (carSpeed < 0) carSpeed = 0; }
        else if (carSpeed < 0) { carSpeed += DECELERATION; if (carSpeed > 0) carSpeed = 0; }
    }

    // ------------ STEERING LOGIC ----------------------------------------------------------------

    let targetSteeringAngle = 0;
    if (keys['KeyA']) targetSteeringAngle =  MAX_STEER_ANGLE;
    if (keys['KeyD']) targetSteeringAngle = -MAX_STEER_ANGLE;

    const lerpRate = (targetSteeringAngle === 0) ? STEER_RETURN_SPEED : STEER_SPEED;
    currentSteeringAngle += (targetSteeringAngle - currentSteeringAngle) * lerpRate;
    currentSteeringAngle  = Math.max(-MAX_STEER_ANGLE, Math.min(MAX_STEER_ANGLE, currentSteeringAngle));

    setSteeringAngle(currentSteeringAngle);

    if (Math.abs(carSpeed) > 0.0001) {
        const speedFactor      = Math.min(Math.abs(carSpeed) / MAX_SPEED, 1.0);
        const highSpeedDamping = 1.0 - speedFactor * 0.8;
        const turnAmount       = currentSteeringAngle * 0.18 * speedFactor * highSpeedDamping;
        car.rotation.y        += (carSpeed >= 0) ? turnAmount : -turnAmount;
    }

    // ------------ VELOCITY LOGIC ----------------------------------------------------------------
    carVelocityZ =  carSpeed * Math.sin(car.rotation.y);
    carVelocityX = -carSpeed * Math.cos(car.rotation.y);

    updateWheelSpin();

    // ----------- VELOCITY & PHYSICS -------------------------------------------------------------

    const physScale = 60;
    const intendedX = carVelocityX * physScale;
    const intendedZ = carVelocityZ * physScale;

    _intendedVelX = intendedX;
    _intendedVelZ = intendedZ;

    carPhysicsBody.velocity.set(
        intendedX,
        carPhysicsBody.velocity.y,
        intendedZ,
    );

    carPhysicsBody.quaternion.set(
        car.quaternion.x, car.quaternion.y,
        car.quaternion.z, car.quaternion.w,
    );
    carPhysicsBody.angularVelocity.set(0, 0, 0);

    physicsWorld.step(1 / 60);

    // ----------- CRASH DETECTION ANIMATE LOOP-------------------------------------------------------------

    if (Math.abs(carSpeed) > CRASH_THRESHOLD) {
        const actualX  = carPhysicsBody.velocity.x;
        const actualZ  = carPhysicsBody.velocity.z;
        const diffX    = _intendedVelX - actualX;
        const diffZ    = _intendedVelZ - actualZ;
        const velDelta = Math.sqrt(diffX * diffX + diffZ * diffZ);

        if (velDelta > CRASH_VEL_DIFF) {
            carSpeed = 0; // dead stop — player must re-accelerate
        }
    }

    car.position.x = carPhysicsBody.position.x;
    car.position.z = carPhysicsBody.position.z;
    carPhysicsBody.position.y = CAR_BOX_HY + CAR_BOX_Y_OFFSET;
    car.position.y = 0;

    if (car.children.length > 0 && car.children[0].material) {
        car.children[0].material.color.setHSL((clock.elapsedTime * 0.01) % 1, 1, 0.5);
    }

    // ----------- CANNON DEBUGGER UPDATE (UNCOMMENT TO ENABLE) --------------------------------------------------

    // if (cannonDebugger) cannonDebugger.update();

    // ------------ CAMERA UPDATE -------------------------------------------------------------

    if (!useOrbitControls) updateCameraFollow();

    requestAnimationFrame(animate);
    renderer.render(scene, camera);
}

setup();

// Reference Built from the Basics of these car mechanics: https://github.com/rbtavares/threejs-car