import { threads } from './measure.mjs';

export function mount(id, dimension, size, density, unit) {
  const panel = document.getElementById(id);
  panel.innerHTML = `<label>${dimension}（厘米）<input type="number" value="${size}"></label>
    <label>每厘米根数<input type="number" value="${density}"></label>
    <label>缩水率 %<input type="number" value="10"></label><output></output>`;
  const result = panel.querySelector('output');
  function refresh() {
    const values = Array.from(panel.querySelectorAll('input'), input => input.valueAsNumber);
    const count = threads(...values);
    result.textContent = count === null ? '请检查尺寸、密度和缩水率' : `${count} ${unit}`;
  }
  panel.addEventListener('input', refresh);
  refresh();
}
