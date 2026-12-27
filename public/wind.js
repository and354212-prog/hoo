// 마이크로 바람 세기를 잰다. 소리는 크기와 성질만 보고, 녹음하거나 어디로도 보내지 않는다.
// 입김은 낮은 소리에 힘이 몰리고 가락이 없는 잡음이다. 말소리와 노래는 가락이 있어 걸러진다.

const LOW = [40, 300];                                   // 입김의 힘이 몰리는 대역
const ALL = [40, 6000];
const TONE = [[160, 320], [320, 640], [640, 1280]];      // 가락이 있는지 보는 대역

export class Wind {
  constructor() {
    this.level = 0;          // 0에서 1 사이의 바람 세기
    this.on = false;
    this._run = 0;
    this._floor = [];
    this._thr = 0.02;
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    if (ctx.state === 'suspended') await ctx.resume();
    const an = ctx.createAnalyser();
    an.fftSize = 4096;
    an.smoothingTimeConstant = 0;
    ctx.createMediaStreamSource(stream).connect(an);
    this._stream = stream; this._ctx = ctx; this._an = an;
    this._td = new Float32Array(an.fftSize);
    this._fd = new Float32Array(an.frequencyBinCount);
    this._hz = ctx.sampleRate / an.fftSize;
    this._top = Math.min(an.frequencyBinCount - 1, Math.round(ALL[1] / this._hz));
    this._avg = new Float32Array(this._top + 1);
    this._floor = []; this._run = 0; this.level = 0;
    this.on = true;
  }

  stop() {
    this.on = false; this.level = 0;
    this._stream?.getTracks().forEach((t) => t.stop());
    this._ctx?.close().catch(() => {});
    this._stream = this._ctx = this._an = null;
  }

  _sum(lo, hi) {
    const a = Math.max(1, Math.round(lo / this._hz)), b = Math.min(this._top, Math.round(hi / this._hz));
    let sum = 0;
    for (let i = a; i <= b; i++) sum += this._avg[i];
    return sum;
  }

  // 한 대역 안에서 힘이 고르게 퍼졌으면 1에 가깝고, 몇 군데에 몰렸으면 0에 가깝다
  _flat(lo, hi) {
    const a = Math.max(1, Math.round(lo / this._hz)), b = Math.min(this._top, Math.round(hi / this._hz));
    let sum = 0, logs = 0;
    for (let i = a; i <= b; i++) { sum += this._avg[i]; logs += Math.log(this._avg[i] + 1e-20); }
    const n = b - a + 1;
    return Math.exp(logs / n) / (sum / n + 1e-20);
  }

  // 화면을 그릴 때마다 한 번 부른다
  read() {
    if (!this.on) return 0;
    const an = this._an;
    an.getFloatTimeDomainData(this._td);
    let sq = 0;
    const from = this._td.length - 1024;                  // 가장 최근 20밀리초쯤
    for (let i = from; i < this._td.length; i++) sq += this._td[i] * this._td[i];
    const rms = Math.sqrt(sq / 1024);

    an.getFloatFrequencyData(this._fd);
    for (let i = 1; i <= this._top; i++) this._avg[i] = this._avg[i] * 0.7 + Math.pow(10, this._fd[i] / 10) * 0.3;

    // 처음 0.4초쯤은 그 자리의 조용한 정도를 잰다
    if (this._floor.length < 24) {
      this._floor.push(rms);
      if (this._floor.length === 24) {
        const s = [...this._floor].sort((x, y) => x - y);
        this._thr = Math.min(0.06, Math.max(0.02, s[12] * 4));
      }
      return 0;
    }

    const lowShare = this._sum(...LOW) / (this._sum(...ALL) + 1e-20);
    // 힘이 많이 실린 대역일수록 크게 쳐서, 가락이 있는 소리가 조용한 대역 덕에 통과하지 못하게 한다
    let flat = 0, weight = 0;
    for (const [lo, hi] of TONE) { const e = this._sum(lo, hi); flat += this._flat(lo, hi) * e; weight += e; }
    flat /= weight + 1e-20;
    const blowing = rms > this._thr && lowShare > 0.5 && flat > 0.35;
    this.debug = { rms, lowShare, flat, thr: this._thr };

    this._run = blowing ? Math.min(12, this._run + 1) : Math.max(0, this._run - 2);
    let target = 0;
    if (this._run >= 5) target = Math.min(1, Math.max(0.15, Math.log10(rms / this._thr) / 1.3));
    this.level += (target - this.level) * (target > this.level ? 0.4 : 0.12);
    if (this.level < 0.01) this.level = 0;
    return this.level;
  }
}
