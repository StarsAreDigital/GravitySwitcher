import * as THREE from 'three';
import { GUI } from 'lil-gui'
import { Player } from './core/player';
import { Obstacle } from './core/obstacle';
import { Orb } from './core/orb';
import { Solid } from './core/solid';
import { AABB, cameraFollow, pointInBox } from './core/common';
import level1 from './core/levels/level-1.json';
import { MTLLoader, OBJLoader, TeapotGeometry } from 'three/examples/jsm/Addons.js';
import { Checkpoint } from './core/checkpoint';
import { Win } from './core/win';

let downKeys = {};
let running = true;
let levelCompleted = false;
let levelTime = 0;
const timer = new THREE.Timer();
const timerDisplay = document.getElementById('timer');
const completionScreen = document.getElementById('completion-screen');

const resultTime = document.getElementById('result-time');
const resultRank = document.getElementById('result-rank');

document.getElementById('restart-level').addEventListener('click', () => {
    window.location.reload();
});

function formatTime(seconds) {
    const totalSeconds = Math.floor(seconds);
    const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
    const remainingSeconds = String(totalSeconds % 60).padStart(2, '0');
    return `${minutes}:${remainingSeconds}`;
}

function getRank(seconds) {
    const totalSeconds = Math.floor(seconds);
    if (totalSeconds < 30) return 'S';
    if (totalSeconds <= 50) return 'A';
    if (totalSeconds <= 70) return 'B';
    return 'C';
}

window.addEventListener('keydown', function (event) {
    if (event.key in downKeys) return;
    downKeys[event.key] = timer.getElapsed();

    if (event.key == 'Escape') {
        running = !running;
    }

    if (event.key == 'r' || event.key == 'R') {
        player.respawn();
    }

    if (event.key == 'h' || event.key == 'H') {
        gui.show(gui._hidden);
    }
});

window.addEventListener('keyup', function (event) {
    delete downKeys[event.key];
});

window.addEventListener('blur', function (event) {
    downKeys = {};
});

function animate(time) {
    timer.update(time);
    if (!running || levelCompleted) return;

    const deltatime = timer.getDelta();
    const elapsed = timer.getElapsed();
    levelTime += deltatime;
    timerDisplay.textContent = formatTime(levelTime);

    player.grounded = false;
    const colliderLeft = new THREE.Vector2(
        player.position.x * player.size.x,
        player.position.y + 0.5 + Math.sign(player.gravity) * 0.5,
    );
    const colliderLeftNudge = new THREE.Vector2(
        colliderLeft.x + 0.001,
        colliderLeft.y
    );
    const colliderRight = new THREE.Vector2(
        player.position.x + player.size.x,
        player.position.y + 0.5 + Math.sign(player.gravity) * 0.5,
    );
    const colliderRightNudge = new THREE.Vector2(
        colliderRight.x - 0.001,
        colliderRight.y
    );
    let leftCollides = false;
    let leftNudgeCollides = false;
    let rightCollides = false;
    let rightNudgeCollides = false;

    for (const block of solidBlocks) {
        leftCollides = leftCollides || pointInBox(colliderLeft, block);
        leftNudgeCollides = leftNudgeCollides || pointInBox(colliderLeftNudge, block);
        rightCollides = rightCollides || pointInBox(colliderRight, block);
        rightNudgeCollides = rightNudgeCollides || pointInBox(colliderRightNudge, block);
    }
    player.grounded = (leftCollides && leftNudgeCollides) || (rightCollides && rightNudgeCollides);

    for (const orb of orbs) {
        orb.update(deltatime);
    }

    player.update({ deltatime, downKeys, elapsed, solidBlocks: solidBlocks, hazards: spikes, checkpoints: checkpoints, orbs: orbs, win: win });

    if (AABB(player, win)) {
        levelCompleted = true;
        resultTime.textContent = formatTime(levelTime);
        resultRank.textContent = getRank(levelTime);
        completionScreen.hidden = false;
    }

    cameraFollow(camera, player);

    renderer.render(scene, camera);
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0, 0.4, 0.8);
const camera = new THREE.PerspectiveCamera(
    75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer();
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const cubeGeometry = new THREE.BoxGeometry(1, 1, 1);
cubeGeometry.translate(0.5, 0.5, 0.5);
const spikeGeometry = new THREE.ConeGeometry(0.5, 1);
spikeGeometry.translate(0.5, 0.5, 0.5);
const basicMaterial = new THREE.MeshBasicMaterial();

const orbGeometry = new THREE.CircleGeometry(0.5, 8);
const orbMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0, 1, 0),
});

const spikeMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1, 0, 0),
});
const groundMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.5, 0.5, 0.5),
});
const flagMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1, 1, 0),
});

const objLoader = new OBJLoader().setPath('resources/');

const obj = await objLoader.loadAsync('checkpointFlag.obj');
const flagGeometry = obj.children[0].geometry;
flagGeometry.scale(1 / 16, 1 / 16, 1 / 16);
flagGeometry.translate(0.5, 0.5, 0.5);

const player = new Player(
    new THREE.Mesh(cubeGeometry, basicMaterial),
    new THREE.Vector2(0, 0),
    new THREE.Vector2(1, 1),
);

const spikes = level1.spikes.map(spike => {
    const obstacle = new Obstacle(
        new THREE.Mesh(spikeGeometry, spikeMaterial),
        new THREE.Vector2(spike.x, spike.y),
        new THREE.Vector2(spike.width, spike.height),
    );
    const rotation = THREE.MathUtils.degToRad(spike.rotation ?? 0);
    const centerOffset = new THREE.Vector2(spike.width / 2, spike.height / 2)
        .rotateAround(new THREE.Vector2(), rotation);

    obstacle.mesh.rotation.z = rotation;
    obstacle.mesh.position.set(
        spike.x + spike.width / 2 - centerOffset.x,
        spike.y + spike.height / 2 - centerOffset.y,
        obstacle.mesh.position.z,
    );
    return obstacle;
});

const checkpoints = level1.checkpoints.map(checkpoint => {
    const checkpointObj = new Checkpoint(
        new THREE.Mesh(flagGeometry, flagMaterial),
        new THREE.Vector2(checkpoint.x, checkpoint.y),
        new THREE.Vector2(checkpoint.width, checkpoint.height),
        checkpoint.gravity
    );
    const rotation = checkpoint.gravity == -1 ? 0 : Math.PI;
    const centerOffset = new THREE.Vector2(checkpoint.width / 2, checkpoint.height / 2)
        .rotateAround(new THREE.Vector2(), rotation);

    checkpointObj.mesh.rotation.z = rotation;
    checkpointObj.mesh.position.set(
        checkpoint.x + checkpoint.width / 2 - centerOffset.x,
        checkpoint.y + checkpoint.height / 2 - centerOffset.y,
        checkpointObj.mesh.position.z,
    );
    return checkpointObj;
});

const solidBlocks = level1.platforms.map(platform => {
    const material = new THREE.MeshBasicMaterial({
        color: platform.color ?? '#808080',
    });

    return new Solid(
        new THREE.Mesh(cubeGeometry, material),
        new THREE.Vector2(platform.x, platform.y),
        new THREE.Vector2(platform.width, platform.height),
    );
});

const orbs = level1.orbs.map(orb =>
    new Orb(
        new THREE.Mesh(orbGeometry, orbMaterial),
        new THREE.Vector2(orb.x, orb.y),
        new THREE.Vector2(orb.width, orb.height)
    )
);

const winGeometry = new TeapotGeometry(1);
const win = new Win(
    new THREE.Mesh(winGeometry, flagMaterial),
    new THREE.Vector2(level1.win.x, level1.win.y),
    new THREE.Vector2(level1.win.width, level1.win.height),
);

const gameElements = [player, ...spikes, ...solidBlocks, ...orbs, ...checkpoints, win];
scene.add(...gameElements.map(x => x.mesh));

camera.position.y = 10;
camera.position.z = 20;

const gui = new GUI();
const playerFolder = gui.addFolder('Player');
playerFolder.add(player.position, 'x').listen();
playerFolder.add(player.position, 'y').listen();
playerFolder.add(player.speed, 'x').listen();
playerFolder.add(player.speed, 'y').listen();
playerFolder.add(player, 'grounded').listen().disable();
const cameraFolder = gui.addFolder('Camera');
cameraFolder.add(camera.position, 'x').listen();
cameraFolder.add(camera.position, 'y').listen();
cameraFolder.add(camera.position, 'z').listen();
gui.hide();

renderer.setAnimationLoop(animate);
