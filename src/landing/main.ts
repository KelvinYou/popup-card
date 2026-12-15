import './landing.css';

// The hero starts as a still of the real card. Tapping it loads the live 3D card, which opens itself,
// so the 160 KB of three.js is only fetched by people who ask for it.
const stage = document.getElementById('stage') as HTMLButtonElement;
stage.addEventListener('click', () => {
  const frame = document.createElement('iframe');
  frame.src = '/card/?demo=anniversary&to=Amy&from=Ben&autoopen=1';
  frame.title = 'Sample pop-up card';
  frame.allow = 'fullscreen';
  stage.replaceWith(frame);
  frame.className = 'stage live';
  frame.focus();
}, { once: true });
