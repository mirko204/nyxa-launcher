const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const path = require('node:path');
class Counter {
  constructor() {
    this.bins = new Uint32Array(10001);
    this.n = 0;
    this.ms = 0;
    this.batch = [];
    this.index = -1;
  }
  read(line) {
    const fields = line.trim().split(',');
    const index = fields.indexOf('MsBetweenPresents');
    if (index >= 0) {
      this.index = index;
      this.swapIndex = fields.indexOf('SwapChainAddress');
      return;
    }
    if (this.index < 0) return;
    const ms = Number(fields[this.index]);
    if (!(ms > 0 && ms <= 1000)) return;
    const chain = fields[this.swapIndex] || 'default';
    if (!this.chain) this.chain = chain;
    if (this.chain !== chain) return;
    this.bins[Math.max(1, Math.round(ms * 10))]++;
    this.n++;
    this.ms += ms;
    this.batch.push(ms);
    if (this.batch.length > 120) this.batch.shift();
    this.latest = Date.now();
  }
  summary() {
    if (!this.n) return null;
    let left = Math.ceil(this.n / 100),
      total = 0;
    for (let i = this.bins.length - 1; left && i > 0; i--) {
      const take = Math.min(this.bins[i], left);
      total += (take * i) / 10;
      left -= take;
    }
    const mean = this.batch.reduce((a, b) => a + b, 0) / this.batch.length;
    return {
      fps: Date.now() - this.latest < 3000 ? Math.round(1000 / mean) : null,
      frame: mean.toFixed(1),
      avg: Math.round((this.n * 1000) / this.ms),
      low: this.n >= 100 ? Math.round((Math.ceil(this.n / 100) * 1000) / total) : null,
    };
  }
}
function observe(native, exe, report) {
  const counter = new Counter();
  const proc = spawn(
    path.join(native, 'PresentMon.exe'),
    [
      '--process_name',
      path.basename(exe),
      '--session_name',
      'Myrix' + process.pid,
      '--output_stdout',
      '--v1_metrics',
      '--no_console_stats',
      '--terminate_on_proc_exit',
    ],
    { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
  );
  let stopped = false;
  createInterface({ input: proc.stdout }).on('line', (line) => counter.read(line));
  proc.on('error', () => {});
  proc.on('close', (code) => {
    if (code && !stopped) report();
  });
  return {
    stop() {
      stopped = true;
      if (proc.exitCode === null) proc.kill();
    },
    summary: () => counter.summary(),
  };
}
module.exports = { Counter, observe };
