import './index.css';
import { GameEngine } from './core/GameEngine';

const canvasMount = document.getElementById('canvas-container');
const hudLayer = document.getElementById('hud-layer');
const modalLayer = document.getElementById('modal-layer');

if (!canvasMount || !hudLayer || !modalLayer) {
  throw new Error('找不到遊戲掛載節點 (#canvas-container / #hud-layer / #modal-layer)');
}

const engine = new GameEngine(canvasMount, hudLayer, modalLayer);

window.addEventListener('beforeunload', () => {
  engine.dispose();
});
