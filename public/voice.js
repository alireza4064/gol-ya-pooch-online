// WebRTC Mesh Voice Chat Manager with speaking level detection
(function () {
  const ICE_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ],
  };

  class VoiceManager {
    constructor() {
      this.active = false;
      this.muted = false;
      this.localStream = null;
      this.peers = new Map(); // peerId -> { pc, audioEl, analyser, dataArray }
      this.sendFn = null;
      this.onSpeakingChange = null;
      this.audioCtx = null;
      this.localAnalyser = null;
      this.localData = null;
      this.speakingTimer = null;
      this.speakingMap = new Map(); // peerId|'me' -> boolean
    }

    init({ sendFn, onSpeakingChange }) {
      this.sendFn = sendFn;
      this.onSpeakingChange = onSpeakingChange;
    }

    async join() {
      if (this.active) return true;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('مرورگر شما از میکروفون/WebRTC پشتیبانی نمی‌کند (یا صفحه روی HTTPS نیست).');
      }
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.active = true;
      this.muted = false;
      this._setupLocalAnalyser();
      this._startSpeakingMonitor();
      this.sendFn({ type: 'voice_join', muted: false });
      return true;
    }

    leave() {
      if (!this.active) return;
      this.active = false;
      this.muted = false;
      if (this.sendFn) this.sendFn({ type: 'voice_leave' });

      for (const peerId of Array.from(this.peers.keys())) {
        this.removePeer(peerId);
      }

      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
      }
      if (this.speakingTimer) {
        clearInterval(this.speakingTimer);
        this.speakingTimer = null;
      }
      this.speakingMap.clear();
      if (this.onSpeakingChange) this.onSpeakingChange(this.speakingMap);
    }

    toggleMute() {
      if (!this.active || !this.localStream) return false;
      this.muted = !this.muted;
      this.localStream.getAudioTracks().forEach((t) => {
        t.enabled = !this.muted;
      });
      if (this.sendFn) this.sendFn({ type: 'voice_mute', muted: this.muted });
      return this.muted;
    }

    async connectToPeers(peersList) {
      if (!this.active) return;
      for (const p of peersList) {
        await this._createOffer(p.id);
      }
    }

    async handleSignal(msg) {
      if (!this.active) return;
      const { type, fromId, data } = msg;

      if (type === 'webrtc_offer') {
        const entry = this._ensurePeer(fromId);
        await entry.pc.setRemoteDescription(new RTCSessionDescription(data));
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        this.sendFn({ type: 'webrtc_answer', toId: fromId, data: answer });
      } else if (type === 'webrtc_answer') {
        const entry = this.peers.get(fromId);
        if (entry) {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(data));
        }
      } else if (type === 'webrtc_ice') {
        const entry = this.peers.get(fromId);
        if (entry && data) {
          try {
            await entry.pc.addIceCandidate(new RTCIceCandidate(data));
          } catch {
            // ignore benign race condition
          }
        }
      }
    }

    removePeer(peerId) {
      const entry = this.peers.get(peerId);
      if (!entry) return;
      try {
        entry.pc.close();
      } catch {}
      if (entry.audioEl && entry.audioEl.parentNode) {
        entry.audioEl.parentNode.removeChild(entry.audioEl);
      }
      this.peers.delete(peerId);
      this.speakingMap.delete(peerId);
    }

    _ensurePeer(peerId) {
      if (this.peers.has(peerId)) return this.peers.get(peerId);

      const pc = new RTCPeerConnection(ICE_CONFIG);
      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      const container = document.getElementById('remote-audios');
      if (container) container.appendChild(audioEl);

      const entry = { pc, audioEl, analyser: null, dataArray: null };
      this.peers.set(peerId, entry);

      if (this.localStream) {
        this.localStream.getTracks().forEach((track) => {
          pc.addTrack(track, this.localStream);
        });
      }

      pc.onicecandidate = (e) => {
        if (e.candidate && this.sendFn) {
          this.sendFn({ type: 'webrtc_ice', toId: peerId, data: e.candidate });
        }
      };

      pc.ontrack = (e) => {
        const [remoteStream] = e.streams;
        audioEl.srcObject = remoteStream;
        audioEl.play().catch(() => {});
        this._attachRemoteAnalyser(entry, remoteStream);
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          this.removePeer(peerId);
        }
      };

      return entry;
    }

    async _createOffer(peerId) {
      const entry = this._ensurePeer(peerId);
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      this.sendFn({ type: 'webrtc_offer', toId: peerId, data: offer });
    }

    _ensureAudioCtx() {
      if (!this.audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.audioCtx = new AC();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    }

    _setupLocalAnalyser() {
      const ctx = this._ensureAudioCtx();
      if (!ctx || !this.localStream) return;
      try {
        const src = ctx.createMediaStreamSource(this.localStream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        this.localAnalyser = analyser;
        this.localData = new Uint8Array(analyser.frequencyBinCount);
      } catch {}
    }

    _attachRemoteAnalyser(entry, stream) {
      const ctx = this._ensureAudioCtx();
      if (!ctx) return;
      try {
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        entry.analyser = analyser;
        entry.dataArray = new Uint8Array(analyser.frequencyBinCount);
      } catch {}
    }

    _getVolume(analyser, arr) {
      if (!analyser || !arr) return 0;
      analyser.getByteFrequencyData(arr);
      let sum = 0;
      for (let i = 0; i < arr.length; i++) sum += arr[i];
      return sum / arr.length;
    }

    _startSpeakingMonitor() {
      if (this.speakingTimer) clearInterval(this.speakingTimer);
      this.speakingTimer = setInterval(() => {
        let changed = false;

        const meSpeaking = !this.muted && this._getVolume(this.localAnalyser, this.localData) > 16;
        if (this.speakingMap.get('me') !== meSpeaking) {
          this.speakingMap.set('me', meSpeaking);
          changed = true;
        }

        for (const [peerId, entry] of this.peers.entries()) {
          const sp = this._getVolume(entry.analyser, entry.dataArray) > 16;
          if (this.speakingMap.get(peerId) !== sp) {
            this.speakingMap.set(peerId, sp);
            changed = true;
          }
        }

        if (changed && this.onSpeakingChange) {
          this.onSpeakingChange(this.speakingMap);
        }
      }, 150);
    }
  }

  window.Voice = new VoiceManager();
})();
