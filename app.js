class VTuberApp {
    constructor() {
        this.video = null;
        this.canvas = null;
        this.ctx = null;
        this.stream = null;
        this.isTracking = false;
        this.isPaused = false;
        this.modelsLoaded = false;
        this.currentCameraIndex = 0;
        this.cameraDevices = [];
        
        this.targetFPS = 10;
        this.frameInterval = 1000 / this.targetFPS;
        this.lastFrameTime = 0;
        this.frameCount = 0;
        this.lastFPSTime = 0;
        this.currentFPS = 0;
        
        this.smoothingFactor = 0.3;
        this.smoothedEyeOpen = 0.8;
        this.smoothedMouthOpen = 0;
        this.smoothedBrowHeight = 0;
        
        this.baseEyeOpen = 0.3;
        this.baseMouthOpen = 0.2;
        
        this.manualMode = false;
        this.manualEyeOpen = 0.8;
        this.manualMouthOpen = 0;
        this.manualBrowHeight = 0;
        
        this.currentExpression = 'neutral';
        this.expressionConfidence = 0;
        this.expressionSmoothing = 0.8;
        
        this.headYaw = 0;
        this.headPitch = 0;
        this.headRoll = 0;
        this.smoothedYaw = 0;
        this.smoothedPitch = 0;
        this.smoothedRoll = 0;
        
        this.expressionHistory = [];
        this.maxExpressionHistory = 5;
        this.expressionScores = {
            neutral: 0,
            happy: 0,
            sad: 0,
            surprised: 0,
            angry: 0
        };
        
        this.hands = null;
        this.handsLoaded = false;
        
        this.currentGesture = 'none';
        this.gestureConfidence = 0;
        this.gestureHistory = [];
        this.maxGestureHistory = 5;
        
        this.currentAction = 'none';
        this.actionStartTime = 0;
        this.actionDuration = 2000;
        this.actionProgress = 0;
        
        this.handLandmarks = null;
        this.lastHandX = 0;
        this.waveCount = 0;
        this.waveDirection = 0;
        
        this.hearts = [];
        this.handState = {
            left: { x: -100, y: 100, angle: 0, waving: false },
            right: { x: 100, y: 100, angle: 0, waving: false }
        };
        
        this.animationId = null;
        this.init();
    }
    
    init() {
        this.video = document.getElementById('video');
        this.canvas = document.getElementById('characterCanvas');
        this.ctx = this.canvas.getContext('2d');
        
        this.setupEventListeners();
        this.loadModels();
        this.drawIdleCharacter();
    }
    
    setupEventListeners() {
        document.getElementById('startBtn').addEventListener('click', () => this.startCamera());
        document.getElementById('toggleBtn').addEventListener('click', () => this.toggleTracking());
        document.getElementById('switchCameraBtn').addEventListener('click', () => this.switchCamera());
        
        const updateSlider = (sliderId, valueDisplayId, transform, updateFn) => {
            const slider = document.getElementById(sliderId);
            const display = document.getElementById(valueDisplayId);
            
            const handleUpdate = () => {
                const value = parseInt(slider.value);
                const transformed = transform(value);
                updateFn(transformed);
                if (display) {
                    display.textContent = sliderId === 'browSlider' ? value : value + '%';
                }
                if (this.manualMode) {
                    this.updateCharacter();
                }
            };
            
            slider.addEventListener('input', handleUpdate);
            slider.addEventListener('change', handleUpdate);
        };
        
        updateSlider('eyeSlider', 'eyeValue', 
            (v) => v / 100, 
            (v) => { this.manualEyeOpen = v; }
        );
        
        updateSlider('mouthSlider', 'mouthValue', 
            (v) => v / 100, 
            (v) => { this.manualMouthOpen = v; }
        );
        
        updateSlider('browSlider', 'browSliderValue', 
            (v) => v / 50, 
            (v) => { this.manualBrowHeight = v; }
        );
        
        document.getElementById('manualMode').addEventListener('change', (e) => {
            this.manualMode = e.target.checked;
            if (this.manualMode) {
                this.manualEyeOpen = parseInt(document.getElementById('eyeSlider').value) / 100;
                this.manualMouthOpen = parseInt(document.getElementById('mouthSlider').value) / 100;
                this.manualBrowHeight = parseInt(document.getElementById('browSlider').value) / 50;
                this.updateCharacter();
            }
        });
    }
    
    async loadModels() {
        this.setStatus('loading', '加载模型中...');
        const progressBar = document.getElementById('progressBar');
        const progressText = document.getElementById('progressText');
        const loadingTip = document.getElementById('loadingTip');
        
        try {
            const modelUrl = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/';
            
            const updateProgress = (percent, tip) => {
                progressBar.style.width = percent + '%';
                progressText.textContent = percent + '%';
                if (tip) loadingTip.textContent = tip;
            };
            
            updateProgress(10, '加载人脸检测模型...');
            await faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl);
            
            updateProgress(40, '加载面部特征点模型...');
            await faceapi.nets.faceLandmark68Net.loadFromUri(modelUrl);
            
            updateProgress(70, '加载手势识别模型...');
            try {
                if (typeof Hands !== 'undefined') {
                    this.hands = new Hands({
                        locateFile: (file) => {
                            return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
                        }
                    });
                    
                    this.hands.setOptions({
                        maxNumHands: 2,
                        modelComplexity: 1,
                        minDetectionConfidence: 0.6,
                        minTrackingConfidence: 0.5
                    });
                    
                    this.hands.onResults((results) => this.onHandsResults(results));
                    this.handsLoaded = true;
                } else {
                    console.warn('MediaPipe Hands 未加载');
                }
            } catch (handsError) {
                console.warn('手势模型加载失败，将跳过手势功能:', handsError);
            }
            
            updateProgress(100, '模型加载完成！');
            
            this.modelsLoaded = true;
            document.getElementById('loadingSection').style.display = 'none';
            document.getElementById('startBtn').disabled = false;
            this.setStatus('ready', '准备就绪');
            
        } catch (error) {
            console.error('模型加载失败:', error);
            this.setStatus('error', '模型加载失败');
            loadingTip.textContent = '模型加载失败，已启用手动模式';
            progressBar.style.width = '100%';
            progressBar.style.background = 'linear-gradient(90deg, #d63031, #e17055)';
            
            document.getElementById('manualMode').checked = true;
            this.manualMode = true;
            this.updateCharacter();
        }
    }
    
    async startCamera() {
        try {
            this.setStatus('loading', '请求摄像头权限...');
            
            const devices = await navigator.mediaDevices.enumerateDevices();
            this.cameraDevices = devices.filter(d => d.kind === 'videoinput');
            
            const constraints = {
                video: {
                    width: { ideal: 640 },
                    height: { ideal: 480 },
                    facingMode: this.currentCameraIndex === 0 ? 'user' : 'environment'
                },
                audio: false
            };
            
            this.stream = await navigator.mediaDevices.getUserMedia(constraints);
            this.video.srcObject = this.stream;
            
            await new Promise(resolve => {
                this.video.onloadedmetadata = () => {
                    this.video.play();
                    resolve();
                };
            });
            
            this.isTracking = true;
            this.isPaused = false;
            
            document.getElementById('startBtn').disabled = true;
            document.getElementById('toggleBtn').disabled = false;
            document.getElementById('toggleBtn').innerHTML = '<span class="btn-icon">⏸</span>暂停跟踪';
            
            if (this.cameraDevices.length > 1) {
                document.getElementById('switchCameraBtn').disabled = false;
            }
            
            this.setStatus('ready', '跟踪中...');
            this.startTrackingLoop();
            
        } catch (error) {
            console.error('无法访问摄像头:', error);
            this.setStatus('error', '无法访问摄像头');
            
            document.getElementById('manualMode').checked = true;
            this.manualMode = true;
            this.updateCharacter();
            
            alert('无法访问摄像头：' + error.message + '\n\n已启用手动表情控制模式。');
        }
    }
    
    async switchCamera() {
        if (this.cameraDevices.length <= 1) return;
        
        this.currentCameraIndex = (this.currentCameraIndex + 1) % this.cameraDevices.length;
        
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
        }
        
        await this.startCamera();
    }
    
    toggleTracking() {
        this.isPaused = !this.isPaused;
        const btn = document.getElementById('toggleBtn');
        
        if (this.isPaused) {
            btn.innerHTML = '<span class="btn-icon">▶</span>继续跟踪';
            this.setStatus('ready', '已暂停');
        } else {
            btn.innerHTML = '<span class="btn-icon">⏸</span>暂停跟踪';
            this.setStatus('ready', '跟踪中...');
        }
    }
    
    startTrackingLoop() {
        this.startGestureLoop();
        
        const loop = (timestamp) => {
            if (!this.isTracking) return;
            
            this.animationId = requestAnimationFrame(loop);
            
            if (timestamp - this.lastFPSTime >= 1000) {
                this.currentFPS = this.frameCount;
                this.frameCount = 0;
                this.lastFPSTime = timestamp;
                document.getElementById('fpsValue').textContent = this.currentFPS;
            }
            
            if (timestamp - this.lastFrameTime < this.frameInterval) return;
            this.lastFrameTime = timestamp;
            this.frameCount++;
            
            this.updateActionProgress(timestamp);
            this.updateHearts();
            
            if (!this.isPaused && !this.manualMode) {
                this.detectAndUpdate();
            } else {
                this.updateCharacter();
            }
        };
        
        this.animationId = requestAnimationFrame(loop);
    }
    
    async startGestureLoop() {
        if (!this.handsLoaded || !this.hands) return;
        
        const gestureLoop = async () => {
            if (!this.isTracking) return;
            
            if (!this.isPaused && !this.manualMode && this.video.videoWidth > 0) {
                try {
                    await this.hands.send({ image: this.video });
                } catch (error) {
                }
            }
            
            requestAnimationFrame(gestureLoop);
        };
        
        gestureLoop();
    }
    
    onHandsResults(results) {
        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            this.handLandmarks = results.multiHandLandmarks[0];
            const handedness = results.multiHandedness ? 
                results.multiHandedness[0].label : 'Right';
            
            const gesture = this.classifyGesture(this.handLandmarks, handedness);
            this.processGesture(gesture, this.handLandmarks);
        } else {
            this.handLandmarks = null;
            if (this.currentGesture !== 'none') {
                this.currentGesture = 'none';
                this.updateGestureUI();
            }
        }
    }
    
    async detectAndUpdate() {
        if (!this.modelsLoaded || !this.video.videoWidth) return;
        
        try {
            const options = new faceapi.TinyFaceDetectorOptions({
                inputSize: 320,
                scoreThreshold: 0.5
            });
            
            const result = await faceapi.detectSingleFace(this.video, options)
                .withFaceLandmarks();
            
            if (result) {
                const landmarks = result.landmarks;
                const detection = result.detection;
                
                this.analyzeExpression(landmarks);
                this.estimateHeadPose(landmarks, detection);
                this.detectExpressionState(landmarks);
            } else {
                this.smoothedEyeOpen = 0.8;
                this.smoothedMouthOpen = 0;
                this.smoothedBrowHeight = 0;
                this.currentExpression = 'neutral';
            }
            
            this.updateCharacter();
            
        } catch (error) {
            console.error('检测错误:', error);
        }
    }
    
    analyzeExpression(landmarks) {
        const leftEye = landmarks.getLeftEye();
        const rightEye = landmarks.getRightEye();
        const mouth = landmarks.getMouth();
        const leftEyebrow = landmarks.getLeftEyeBrow();
        const rightEyebrow = landmarks.getRightEyeBrow();
        const nose = landmarks.getNose();
        
        const leftEAR = this.calculateEAR(leftEye);
        const rightEAR = this.calculateEAR(rightEye);
        const avgEAR = (leftEAR + rightEAR) / 2;
        
        const earMin = 0.15;
        const earMax = 0.4;
        const normalizedEye = Math.max(0, Math.min(1, (avgEAR - earMin) / (earMax - earMin)));
        
        const mar = this.calculateMAR(mouth);
        const marMin = 0.02;
        const marMax = 0.35;
        const normalizedMouth = Math.max(0, Math.min(1, (mar - marMin) / (marMax - marMin)));
        
        const browAvgY = (this.averageY(leftEyebrow) + this.averageY(rightEyebrow)) / 2;
        const noseTopY = nose[0].y;
        const browDistance = noseTopY - browAvgY;
        
        const browMin = 40;
        const browMax = 80;
        const normalizedBrow = Math.max(-1, Math.min(1, (browDistance - (browMin + browMax) / 2) / ((browMax - browMin) / 2)));
        
        this.smoothedEyeOpen += (normalizedEye - this.smoothedEyeOpen) * this.smoothingFactor;
        this.smoothedMouthOpen += (normalizedMouth - this.smoothedMouthOpen) * this.smoothingFactor;
        this.smoothedBrowHeight += (normalizedBrow - this.smoothedBrowHeight) * this.smoothingFactor;
        
        document.getElementById('earValue').textContent = avgEAR.toFixed(3);
        document.getElementById('marValue').textContent = mar.toFixed(3);
        document.getElementById('browValue').textContent = normalizedBrow.toFixed(2);
    }
    
    estimateHeadPose(landmarks, detection) {
        const points = landmarks.positions;
        
        const leftEye = landmarks.getLeftEye();
        const rightEye = landmarks.getRightEye();
        const nose = landmarks.getNose();
        const leftCheek = points[2];
        const rightCheek = points[14];
        const chin = points[8];
        const forehead = points[27];
        
        const leftEyeCenter = this.averagePoint(leftEye);
        const rightEyeCenter = this.averagePoint(rightEye);
        const noseTip = nose[3];
        
        const eyeDx = rightEyeCenter.x - leftEyeCenter.x;
        const eyeDy = rightEyeCenter.y - leftEyeCenter.y;
        this.headRoll = Math.atan2(eyeDy, eyeDx);
        
        const faceWidth = detection.box.width;
        const faceCenterX = detection.box.x + faceWidth / 2;
        const noseCenterX = noseTip.x;
        const yawRatio = (noseCenterX - faceCenterX) / (faceWidth / 2);
        this.headYaw = yawRatio * Math.PI / 3;
        
        const faceHeight = detection.box.height;
        const faceCenterY = detection.box.y + faceHeight / 2;
        const noseCenterY = noseTip.y;
        const pitchRatio = (noseCenterY - faceCenterY) / (faceHeight / 2);
        this.headPitch = pitchRatio * Math.PI / 4;
        
        this.smoothedYaw += (this.headYaw - this.smoothedYaw) * this.smoothingFactor;
        this.smoothedPitch += (this.headPitch - this.smoothedPitch) * this.smoothingFactor;
        this.smoothedRoll += (this.headRoll - this.smoothedRoll) * this.smoothingFactor;
        
        this.updateHeadPoseUI();
    }
    
    updateHeadPoseUI() {
        const yawDeg = (this.smoothedYaw * 180 / Math.PI).toFixed(1);
        const pitchDeg = (this.smoothedPitch * 180 / Math.PI).toFixed(1);
        const rollDeg = (this.smoothedRoll * 180 / Math.PI).toFixed(1);
        
        const yawEl = document.getElementById('yawValue');
        const pitchEl = document.getElementById('pitchValue');
        const rollEl = document.getElementById('rollValue');
        
        if (yawEl) yawEl.textContent = yawDeg + '°';
        if (pitchEl) pitchEl.textContent = pitchDeg + '°';
        if (rollEl) rollEl.textContent = rollDeg + '°';
    }
    
    classifyGesture(landmarks, handedness) {
        const isRight = handedness === 'Right';
        
        const wrist = landmarks[0];
        const thumbTip = landmarks[4];
        const thumbIP = landmarks[3];
        const indexTip = landmarks[8];
        const indexPIP = landmarks[6];
        const middleTip = landmarks[12];
        const middlePIP = landmarks[10];
        const ringTip = landmarks[16];
        const ringPIP = landmarks[14];
        const pinkyTip = landmarks[20];
        const pinkyPIP = landmarks[18];
        
        const dist = (p1, p2) => Math.sqrt(
            Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2)
        );
        
        const fingersExtended = {
            thumb: thumbTip.y < thumbIP.y,
            index: indexTip.y < indexPIP.y,
            middle: middleTip.y < middlePIP.y,
            ring: ringTip.y < ringPIP.y,
            pinky: pinkyTip.y < pinkyPIP.y
        };
        
        const thumbIndexDist = dist(thumbTip, indexTip);
        const thumbMiddleDist = dist(thumbTip, middleTip);
        const indexMiddleDist = dist(indexTip, middleTip);
        
        const openHand = fingersExtended.index && fingersExtended.middle && 
                        fingersExtended.ring && fingersExtended.pinky;
        
        const closedFist = !fingersExtended.index && !fingersExtended.middle && 
                          !fingersExtended.ring && !fingersExtended.pinky;
        
        if (openHand) {
            return 'wave';
        }
        
        if (closedFist) {
            return 'fist';
        }
        
        if (fingersExtended.index && !fingersExtended.middle && 
            !fingersExtended.ring && !fingersExtended.pinky) {
            if (thumbIndexDist > 0.15) {
                return 'heart';
            }
        }
        
        if (fingersExtended.index && fingersExtended.middle && 
            !fingersExtended.ring && !fingersExtended.pinky) {
            if (thumbIndexDist > 0.12) {
                return 'peace';
            }
        }
        
        if (thumbIndexDist < 0.08 && fingersExtended.middle && 
            fingersExtended.ring && fingersExtended.pinky) {
            return 'ok';
        }
        
        if (fingersExtended.index && fingersExtended.middle && 
            fingersExtended.ring && !fingersExtended.pinky) {
            return 'three';
        }
        
        if (fingersExtended.index && fingersExtended.middle && 
            fingersExtended.ring && fingersExtended.pinky && !fingersExtended.thumb) {
            return 'four';
        }
        
        return 'open';
    }
    
    processGesture(gesture, landmarks) {
        const now = Date.now();
        
        this.gestureHistory.push({ gesture, timestamp: now });
        if (this.gestureHistory.length > this.maxGestureHistory) {
            this.gestureHistory.shift();
        }
        
        const counts = {};
        for (const item of this.gestureHistory) {
            counts[item.gesture] = (counts[item.gesture] || 0) + 1;
        }
        
        let stableGesture = gesture;
        let maxCount = 0;
        for (const [g, count] of Object.entries(counts)) {
            if (count > maxCount) {
                maxCount = count;
                stableGesture = g;
            }
        }
        
        const threshold = Math.ceil(this.maxGestureHistory * 0.6);
        if (maxCount >= threshold) {
            if (stableGesture !== this.currentGesture) {
                this.currentGesture = stableGesture;
                this.triggerAction(stableGesture);
            }
        }
        
        if (landmarks) {
            const wrist = landmarks[0];
            const indexTip = landmarks[8];
            const palmX = wrist.x - 0.5;
            const palmY = wrist.y - 0.5;
            
            const targetHandX = palmX * 300;
            const targetHandY = palmY * 200 + 50;
            
            if (this.currentAction === 'none') {
                this.handState.right.x += (targetHandX - this.handState.right.x) * 0.2;
                this.handState.right.y += (targetHandY - this.handState.right.y) * 0.2;
            }
        }
        
        this.updateGestureUI();
    }
    
    triggerAction(gesture) {
        const now = Date.now();
        
        if (this.currentAction !== 'none' && 
            (now - this.actionStartTime) < this.actionDuration) {
            return;
        }
        
        this.actionStartTime = now;
        this.actionProgress = 0;
        
        switch (gesture) {
            case 'wave':
                this.currentAction = 'wave';
                this.actionDuration = 2000;
                break;
            case 'heart':
                this.currentAction = 'heart';
                this.actionDuration = 2500;
                this.spawnHearts();
                break;
            case 'ok':
                this.currentAction = 'nod';
                this.actionDuration = 1500;
                break;
            case 'fist':
                this.currentAction = 'fist';
                this.actionDuration = 1500;
                break;
            case 'peace':
                this.currentAction = 'peace';
                this.actionDuration = 2000;
                break;
            default:
                this.currentAction = 'none';
                break;
        }
        
        this.updateActionUI();
    }
    
    updateActionProgress(timestamp) {
        if (this.currentAction === 'none') return;
        
        const elapsed = timestamp - this.actionStartTime;
        this.actionProgress = Math.min(1, elapsed / this.actionDuration);
        
        if (this.actionProgress >= 1) {
            this.currentAction = 'none';
            this.updateActionUI();
        }
    }
    
    spawnHearts() {
        const canvas = this.canvas;
        for (let i = 0; i < 8; i++) {
            this.hearts.push({
                x: canvas.width / 2 + (Math.random() - 0.5) * 100,
                y: canvas.height / 2 + 50,
                size: 20 + Math.random() * 20,
                speedY: 2 + Math.random() * 2,
                speedX: (Math.random() - 0.5) * 2,
                rotation: Math.random() * Math.PI * 2,
                rotationSpeed: (Math.random() - 0.5) * 0.1,
                opacity: 1,
                life: 1
            });
        }
    }
    
    updateHearts() {
        this.hearts = this.hearts.filter(heart => {
            heart.x += heart.speedX;
            heart.y -= heart.speedY;
            heart.rotation += heart.rotationSpeed;
            heart.life -= 0.01;
            heart.opacity = heart.life;
            heart.size *= 0.995;
            
            return heart.life > 0;
        });
    }
    
    updateGestureUI() {
        const gestureEl = document.getElementById('gestureValue');
        const statusEl = document.getElementById('gestureStatus');
        
        const emojiMap = {
            none: '🖐️ 等待手势...',
            wave: '🖐️ 挥手',
            heart: '🤟 比心',
            ok: '👌 OK',
            fist: '✊ 拳头',
            peace: '✌️ 剪刀手',
            open: '🖐️ 张开手',
            three: '3️⃣ 三指',
            four: '4️⃣ 四指'
        };
        
        if (gestureEl) {
            gestureEl.textContent = emojiMap[this.currentGesture] || '🖐️ 等待手势...';
        }
        
        if (statusEl) {
            statusEl.textContent = this.handLandmarks ? '已检测' : '未检测';
            statusEl.style.color = this.handLandmarks ? '#55efc4' : '#ffeaa7';
        }
    }
    
    updateActionUI() {
        const actionEl = document.getElementById('actionStatus');
        
        const actionMap = {
            none: '无动作',
            wave: '👋 角色挥手中...',
            heart: '💖 发射爱心...',
            nod: '🙂 点头中...',
            fist: '✊ 握拳中...',
            peace: '✌️ 剪刀手...'
        };
        
        if (actionEl) {
            actionEl.textContent = actionMap[this.currentAction] || '无动作';
        }
    }
    
    detectExpressionState(landmarks) {
        const mouth = landmarks.getMouth();
        const leftEyebrow = landmarks.getLeftEyeBrow();
        const rightEyebrow = landmarks.getRightEyeBrow();
        const leftEye = landmarks.getLeftEye();
        const rightEye = landmarks.getRightEye();
        const nose = landmarks.getNose();
        const jaw = landmarks.getJawOutline();
        
        const features = this.extractExpressionFeatures(
            mouth, leftEyebrow, rightEyebrow, leftEye, rightEye, nose, jaw
        );
        
        const scores = this.calculateExpressionScores(features);
        
        this.expressionScores = scores;
        
        let maxExpression = 'neutral';
        let maxScore = 0;
        
        for (const [expr, score] of Object.entries(scores)) {
            if (score > maxScore) {
                maxScore = score;
                maxExpression = expr;
            }
        }
        
        this.expressionHistory.push({
            expression: maxExpression,
            score: maxScore,
            timestamp: Date.now()
        });
        
        if (this.expressionHistory.length > this.maxExpressionHistory) {
            this.expressionHistory.shift();
        }
        
        const stableExpression = this.getStableExpression();
        
        if (maxScore > 0.3 && stableExpression !== this.currentExpression) {
            this.currentExpression = stableExpression;
        }
        
        this.updateExpressionUI();
        this.updateExpressionDebugUI(scores, features);
    }
    
    extractExpressionFeatures(mouth, leftBrow, rightBrow, leftEye, rightEye, nose, jaw) {
        const dist = (p1, p2) => Math.sqrt(
            Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2)
        );
        
        const leftCorner = mouth[6];
        const rightCorner = mouth[0];
        const topLip = mouth[3];
        const bottomLip = mouth[9];
        const mouthTop = mouth[3];
        const mouthBottom = mouth[9];
        const upperLipTop = mouth[2];
        const lowerLipBottom = mouth[10];
        
        const noseTop = nose[0];
        const noseBottom = nose[3];
        const chin = jaw[8];
        
        const leftEyeCenter = this.averagePoint(leftEye);
        const rightEyeCenter = this.averagePoint(rightEye);
        
        const faceWidth = dist(leftEyeCenter, rightEyeCenter) * 1.5;
        const faceHeight = dist(noseTop, chin) * 1.5;
        
        const cornerAvgY = (leftCorner.y + rightCorner.y) / 2;
        const lipCenterY = (mouthTop.y + mouthBottom.y) / 2;
        const smileRatio = (lipCenterY - cornerAvgY) / (faceHeight * 0.15);
        const smileScore = Math.max(-1, Math.min(1, smileRatio * 3));
        
        const mouthWidth = dist(leftCorner, rightCorner);
        const mouthHeight = dist(mouthTop, mouthBottom);
        const mouthOpenRatio = mouthHeight / faceHeight;
        const mouthOpenScore = Math.max(0, Math.min(1, (mouthOpenRatio - 0.02) / 0.15));
        
        const leftBrowY = this.averageY(leftBrow);
        const rightBrowY = this.averageY(rightBrow);
        const browAvgY = (leftBrowY + rightBrowY) / 2;
        const eyeAvgY = (leftEyeCenter.y + rightEyeCenter.y) / 2;
        const browEyeDistance = eyeAvgY - browAvgY;
        const browRaiseRatio = (browEyeDistance / (faceHeight * 0.12)) - 1;
        const browRaiseScore = Math.max(-1, Math.min(1, browRaiseRatio * 1.5));
        
        const leftEAR = this.calculateEAR(leftEye);
        const rightEAR = this.calculateEAR(rightEye);
        const avgEAR = (leftEAR + rightEAR) / 2;
        const eyeOpenScore = Math.max(0, Math.min(1, (avgEAR - 0.15) / 0.25));
        
        const leftInnerBrow = leftBrow[2];
        const rightInnerBrow = rightBrow[2];
        const leftOuterBrow = leftBrow[4];
        const rightOuterBrow = rightBrow[4];
        
        const browInnerOuterDiffLeft = leftInnerBrow.y - leftOuterBrow.y;
        const browInnerOuterDiffRight = rightInnerBrow.y - rightOuterBrow.y;
        const browFrownScore = Math.max(-1, Math.min(1, 
            (browInnerOuterDiffLeft + browInnerOuterDiffRight) / (faceHeight * 0.1)
        ));
        
        const upperLipHeight = dist(upperLipTop, mouthTop);
        const lowerLipHeight = dist(mouthBottom, lowerLipBottom);
        const lipPuckerScore = Math.max(-1, Math.min(1, 
            (upperLipHeight + lowerLipHeight) / (faceHeight * 0.08) - 1
        ));
        
        return {
            smileScore,
            mouthOpenScore,
            browRaiseScore,
            eyeOpenScore,
            browFrownScore,
            lipPuckerScore,
            faceWidth,
            faceHeight
        };
    }
    
    calculateExpressionScores(features) {
        const { smileScore, mouthOpenScore, browRaiseScore, eyeOpenScore, browFrownScore } = features;
        
        const scores = {
            neutral: 0.5,
            happy: 0,
            sad: 0,
            surprised: 0,
            angry: 0
        };
        
        const happyScore = smileScore * 0.6 + 
                          (1 - Math.abs(mouthOpenScore - 0.15)) * 0.2 + 
                          (1 - browFrownScore) * 0.2;
        if (smileScore > 0.2) {
            scores.happy = Math.max(0, happyScore);
        }
        
        const sadScore = (-smileScore) * 0.4 + 
                         (-browRaiseScore) * 0.3 + 
                         (1 - eyeOpenScore) * 0.2 +
                         browFrownScore * 0.1;
        if (smileScore < -0.1 || browFrownScore > 0.1) {
            scores.sad = Math.max(0, sadScore);
        }
        
        const surprisedScore = browRaiseScore * 0.4 + 
                              eyeOpenScore * 0.3 + 
                              mouthOpenScore * 0.3;
        if (browRaiseScore > 0.15 && mouthOpenScore > 0.1) {
            scores.surprised = Math.max(0, surprisedScore);
        }
        
        const angryScore = (-browRaiseScore) * 0.3 + 
                          browFrownScore * 0.4 + 
                          (1 - smileScore) * 0.2 +
                          mouthOpenScore * 0.1;
        if (browFrownScore > 0.15 || (browRaiseScore < -0.1 && mouthOpenScore > 0.1)) {
            scores.angry = Math.max(0, angryScore);
        }
        
        const totalOther = scores.happy + scores.sad + scores.surprised + scores.angry;
        if (totalOther > 0.2) {
            scores.neutral = Math.max(0, 0.5 - totalOther * 0.5);
        }
        
        return scores;
    }
    
    getStableExpression() {
        if (this.expressionHistory.length < 3) {
            return this.currentExpression;
        }
        
        const counts = {};
        let maxCount = 0;
        let maxExpr = this.currentExpression;
        
        for (const item of this.expressionHistory) {
            counts[item.expression] = (counts[item.expression] || 0) + 1;
            if (counts[item.expression] > maxCount) {
                maxCount = counts[item.expression];
                maxExpr = item.expression;
            }
        }
        
        const threshold = Math.ceil(this.expressionHistory.length * 0.6);
        if (maxCount >= threshold) {
            return maxExpr;
        }
        
        return this.currentExpression;
    }
    
    updateExpressionDebugUI(scores, features) {
        const debugHtml = `
            <div class="score-item"><span class="score-label">😊 高兴:</span><span class="score-bar"><span style="width: ${Math.round(scores.happy * 100)}%"></span></span><span class="score-val">${scores.happy.toFixed(2)}</span></div>
            <div class="score-item"><span class="score-label">😢 悲伤:</span><span class="score-bar"><span style="width: ${Math.round(scores.sad * 100)}%"></span></span><span class="score-val">${scores.sad.toFixed(2)}</span></div>
            <div class="score-item"><span class="score-label">😮 惊讶:</span><span class="score-bar"><span style="width: ${Math.round(scores.surprised * 100)}%"></span></span><span class="score-val">${scores.surprised.toFixed(2)}</span></div>
            <div class="score-item"><span class="score-label">😠 生气:</span><span class="score-bar"><span style="width: ${Math.round(scores.angry * 100)}%"></span></span><span class="score-val">${scores.angry.toFixed(2)}</span></div>
        `;
        
        const debugEl = document.getElementById('expressionScores');
        if (debugEl) {
            debugEl.innerHTML = debugHtml;
        }
    }
    
    calculateSmileScore(mouth) {
        const dist = (p1, p2) => Math.sqrt(
            Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2)
        );
        
        const leftCorner = mouth[6];
        const rightCorner = mouth[0];
        const topLip = mouth[3];
        const bottomLip = mouth[9];
        const centerTop = mouth[3];
        
        const cornerHeight = (leftCorner.y + rightCorner.y) / 2;
        const centerHeight = centerTop.y;
        
        const smileRatio = (cornerHeight - centerHeight) / (dist(leftCorner, rightCorner) / 2);
        
        return Math.max(-1, Math.min(1, smileRatio * 2));
    }
    
    updateExpressionUI() {
        const expressionEl = document.getElementById('expressionValue');
        const emojiMap = {
            neutral: '😐 中性',
            happy: '😊 高兴',
            sad: '😢 悲伤',
            surprised: '😮 惊讶',
            angry: '😠 生气'
        };
        
        if (expressionEl) {
            expressionEl.textContent = emojiMap[this.currentExpression] || '😐 中性';
        }
    }
    
    calculateEAR(eye) {
        const dist = (p1, p2) => Math.sqrt(
            Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2)
        );
        
        const v1 = dist(eye[1], eye[5]);
        const v2 = dist(eye[2], eye[4]);
        const h = dist(eye[0], eye[3]);
        
        return (v1 + v2) / (2 * h);
    }
    
    calculateMAR(mouth) {
        const dist = (p1, p2) => Math.sqrt(
            Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2)
        );
        
        const v = dist(mouth[13], mouth[19]);
        const h = dist(mouth[0], mouth[6]);
        
        return v / h;
    }
    
    averageY(points) {
        return points.reduce((sum, p) => sum + p.y, 0) / points.length;
    }
    
    averagePoint(points) {
        const sum = points.reduce((acc, p) => ({
            x: acc.x + p.x,
            y: acc.y + p.y
        }), { x: 0, y: 0 });
        return {
            x: sum.x / points.length,
            y: sum.y / points.length
        };
    }
    
    updateCharacter() {
        const eyeOpen = this.manualMode ? this.manualEyeOpen : this.smoothedEyeOpen;
        const mouthOpen = this.manualMode ? this.manualMouthOpen : this.smoothedMouthOpen;
        const browHeight = this.manualMode ? this.manualBrowHeight : this.smoothedBrowHeight;
        
        const expression = this.manualMode ? 'neutral' : this.currentExpression;
        const yaw = this.manualMode ? 0 : this.smoothedYaw;
        const pitch = this.manualMode ? 0 : this.smoothedPitch;
        const roll = this.manualMode ? 0 : this.smoothedRoll;
        
        this.drawCharacter(eyeOpen, mouthOpen, browHeight, expression, yaw, pitch, roll);
    }
    
    drawIdleCharacter() {
        this.drawCharacter(0.8, 0, 0, 'neutral', 0, 0, 0);
    }
    
    drawCharacter(eyeOpen, mouthOpen, browHeight, expression, yaw, pitch, roll) {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;
        
        ctx.clearRect(0, 0, w, h);
        
        const centerX = w / 2;
        const centerY = h / 2 - 30;
        
        this.drawBackground(ctx, w, h);
        
        this.drawBody(ctx, centerX, centerY + 150);
        this.drawArms(ctx, centerX, centerY + 150);
        
        ctx.save();
        
        let headOffsetX = -yaw * 80;
        let headOffsetY = pitch * 50;
        
        if (this.currentAction === 'nod') {
            const nodAmount = Math.sin(this.actionProgress * Math.PI * 6) * 15 * Math.max(0, 1 - this.actionProgress * 0.5);
            headOffsetY += nodAmount;
        }
        
        const scaleX = 1 + Math.sin(yaw) * 0.15;
        
        ctx.translate(centerX + headOffsetX, centerY + headOffsetY);
        ctx.rotate(roll);
        ctx.scale(scaleX, 1);
        
        const drawX = 0;
        const drawY = 0;
        
        this.drawHair(ctx, drawX, drawY);
        this.drawFace(ctx, drawX, drawY);
        this.drawNeck(ctx, drawX, drawY);
        
        const expressionData = this.getExpressionParams(expression);
        
        this.drawEyebrows(ctx, drawX, drawY, browHeight + expressionData.browOffset, expressionData);
        this.drawEyes(ctx, drawX, drawY, eyeOpen, expressionData, yaw, pitch);
        this.drawNose(ctx, drawX, drawY);
        this.drawMouth(ctx, drawX, drawY, mouthOpen, expressionData);
        this.drawBlush(ctx, drawX, drawY, expressionData);
        
        ctx.restore();
        
        this.drawHearts(ctx);
        this.drawHandEffects(ctx, centerX, centerY + 150);
    }
    
    drawBody(ctx, cx, cy) {
        ctx.save();
        
        const gradient = ctx.createLinearGradient(cx - 80, cy - 50, cx + 80, cy + 100);
        gradient.addColorStop(0, '#74b9ff');
        gradient.addColorStop(1, '#0984e3');
        
        ctx.fillStyle = gradient;
        
        ctx.beginPath();
        ctx.moveTo(cx - 60, cy - 50);
        ctx.quadraticCurveTo(cx - 90, cy + 30, cx - 70, cy + 100);
        ctx.lineTo(cx + 70, cy + 100);
        ctx.quadraticCurveTo(cx + 90, cy + 30, cx + 60, cy - 50);
        ctx.closePath();
        ctx.fill();
        
        ctx.fillStyle = '#ffeaa7';
        ctx.beginPath();
        ctx.moveTo(cx - 25, cy - 50);
        ctx.lineTo(cx, cy - 10);
        ctx.lineTo(cx + 25, cy - 50);
        ctx.closePath();
        ctx.fill();
        
        ctx.restore();
    }
    
    drawArms(ctx, cx, cy) {
        ctx.save();
        
        const armGradient = ctx.createLinearGradient(0, cy - 60, 0, cy + 20);
        armGradient.addColorStop(0, '#74b9ff');
        armGradient.addColorStop(1, '#0984e3');
        
        ctx.fillStyle = armGradient;
        
        let leftWave = 0;
        let rightWave = 0;
        
        if (this.currentAction === 'wave') {
            const wavePhase = this.actionProgress * Math.PI * 6;
            rightWave = Math.sin(wavePhase) * 30;
        }
        
        ctx.save();
        ctx.translate(cx - 60, cy - 30);
        ctx.rotate(-0.3 - rightWave * 0.01);
        
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(-40, 20, -50, 80);
        ctx.lineTo(-35, 85);
        ctx.quadraticCurveTo(-25, 30, 0, 10);
        ctx.closePath();
        ctx.fill();
        
        this.drawHand(ctx, -50, 80, 'left');
        ctx.restore();
        
        ctx.save();
        ctx.translate(cx + 60, cy - 30);
        ctx.rotate(0.3 + rightWave * 0.01);
        
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(40, 20, 50, 80);
        ctx.lineTo(35, 85);
        ctx.quadraticCurveTo(25, 30, 0, 10);
        ctx.closePath();
        ctx.fill();
        
        this.drawHand(ctx, 50, 80, 'right');
        ctx.restore();
        
        ctx.restore();
    }
    
    drawHand(ctx, x, y, side) {
        ctx.save();
        ctx.translate(x, y);
        
        const isRight = side === 'right';
        const scaleX = isRight ? 1 : -1;
        ctx.scale(scaleX, 1);
        
        const skinGradient = ctx.createRadialGradient(0, 0, 5, 0, 0, 25);
        skinGradient.addColorStop(0, '#ffecd2');
        skinGradient.addColorStop(1, '#fcb69f');
        
        ctx.fillStyle = skinGradient;
        ctx.strokeStyle = '#f8b195';
        ctx.lineWidth = 1;
        
        ctx.beginPath();
        ctx.ellipse(0, 0, 20, 18, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        
        let fingers = [
            { angle: -0.5, length: 15, width: 5 },
            { angle: -0.2, length: 18, width: 5 },
            { angle: 0.1, length: 20, width: 5 },
            { angle: 0.4, length: 16, width: 4.5 }
        ];
        
        if (this.currentAction === 'fist') {
            fingers = fingers.map(f => ({
                ...f,
                length: f.length * 0.3,
                angle: f.angle + 0.3
            }));
        } else if (this.currentAction === 'peace') {
            fingers = fingers.map((f, i) => ({
                ...f,
                length: i < 2 ? f.length : f.length * 0.3
            }));
        }
        
        fingers.forEach(finger => {
            ctx.save();
            ctx.rotate(finger.angle);
            
            ctx.beginPath();
            ctx.ellipse(15 + finger.length/2, 0, finger.length/2, finger.width, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            
            ctx.restore();
        });
        
        ctx.beginPath();
        ctx.ellipse(-12, -5, 8, 5, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        
        ctx.restore();
    }
    
    drawHandEffects(ctx, cx, cy) {
        if (this.currentAction === 'heart' && this.hearts.length > 0) {
            return;
        }
        
        if (this.currentAction === 'peace') {
            ctx.save();
            ctx.globalAlpha = 0.5 + Math.sin(Date.now() * 0.01) * 0.2;
            ctx.fillStyle = '#fdcb6e';
            ctx.font = '30px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('✨', cx + 80, cy - 20);
            ctx.fillText('✨', cx + 100, cy + 10);
            ctx.restore();
        }
        
        if (this.currentAction === 'fist') {
            ctx.save();
            const scale = 1 + Math.sin(this.actionProgress * Math.PI) * 0.3;
            ctx.globalAlpha = 0.6 * (1 - this.actionProgress);
            ctx.fillStyle = '#e17055';
            ctx.font = `${40 * scale}px Arial`;
            ctx.textAlign = 'center';
            ctx.fillText('💥', cx + 80, cy + 50);
            ctx.restore();
        }
    }
    
    drawHearts(ctx) {
        if (this.hearts.length === 0) return;
        
        this.hearts.forEach(heart => {
            ctx.save();
            ctx.translate(heart.x, heart.y);
            ctx.rotate(heart.rotation);
            ctx.globalAlpha = heart.opacity;
            ctx.fillStyle = '#ff7675';
            ctx.strokeStyle = '#d63031';
            ctx.lineWidth = 2;
            
            this.drawHeartShape(ctx, 0, 0, heart.size);
            
            ctx.fill();
            ctx.stroke();
            
            ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.beginPath();
            ctx.arc(-heart.size * 0.3, -heart.size * 0.2, heart.size * 0.15, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.restore();
        });
    }
    
    drawHeartShape(ctx, x, y, size) {
        const s = size / 3;
        ctx.beginPath();
        ctx.moveTo(x, y + s);
        ctx.bezierCurveTo(x, y, x - s * 2, y, x - s * 2, y + s);
        ctx.bezierCurveTo(x - s * 2, y + s * 2, x, y + s * 3, x, y + s * 3.5);
        ctx.bezierCurveTo(x, y + s * 3, x + s * 2, y + s * 2, x + s * 2, y + s);
        ctx.bezierCurveTo(x + s * 2, y, x, y, x, y + s);
        ctx.closePath();
    }
    
    getExpressionParams(expression) {
        const params = {
            neutral: {
                name: 'neutral',
                browOffset: 0,
                eyeSquint: 0,
                eyeCurvature: 0,
                mouthCurve: 0,
                blushOpacity: 0.4
            },
            happy: {
                name: 'happy',
                browOffset: 0.1,
                eyeSquint: 0.3,
                eyeCurvature: 0.5,
                mouthCurve: 1,
                blushOpacity: 0.7
            },
            sad: {
                name: 'sad',
                browOffset: -0.3,
                eyeSquint: 0.1,
                eyeCurvature: -0.3,
                mouthCurve: -0.5,
                blushOpacity: 0.3
            },
            surprised: {
                name: 'surprised',
                browOffset: 0.8,
                eyeSquint: -0.5,
                eyeCurvature: 0,
                mouthCurve: 0,
                blushOpacity: 0.5
            },
            angry: {
                name: 'angry',
                browOffset: -0.5,
                eyeSquint: 0.2,
                eyeCurvature: -0.2,
                mouthCurve: -0.3,
                blushOpacity: 0.3
            }
        };
        
        return params[expression] || params.neutral;
    }
    
    drawBackground(ctx, w, h) {
        const gradient = ctx.createLinearGradient(0, 0, 0, h);
        gradient.addColorStop(0, '#e8f5e9');
        gradient.addColorStop(0.5, '#c8e6c9');
        gradient.addColorStop(1, '#a5d6a7');
        
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, w, h);
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        this.drawCloud(ctx, 80, 80, 40);
        this.drawCloud(ctx, w - 100, 60, 50);
        this.drawCloud(ctx, w / 2 + 100, 100, 35);
    }
    
    drawCloud(ctx, x, y, size) {
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.arc(x + size * 0.8, y - size * 0.2, size * 0.7, 0, Math.PI * 2);
        ctx.arc(x + size * 1.5, y, size * 0.6, 0, Math.PI * 2);
        ctx.arc(x + size * 0.3, y + size * 0.3, size * 0.5, 0, Math.PI * 2);
        ctx.fill();
    }
    
    drawHair(ctx, cx, cy) {
        ctx.fillStyle = '#2d3436';
        
        ctx.beginPath();
        ctx.ellipse(cx, cy - 80, 130, 100, 0, Math.PI, 0);
        ctx.fill();
        
        ctx.beginPath();
        ctx.moveTo(cx - 130, cy - 80);
        ctx.bezierCurveTo(cx - 180, cy - 20, cx - 170, cy + 120, cx - 120, cy + 180);
        ctx.lineTo(cx - 90, cy + 180);
        ctx.bezierCurveTo(cx - 110, cy + 80, cx - 100, cy, cx - 95, cy - 60);
        ctx.fill();
        
        ctx.beginPath();
        ctx.moveTo(cx + 130, cy - 80);
        ctx.bezierCurveTo(cx + 180, cy - 20, cx + 170, cy + 120, cx + 120, cy + 180);
        ctx.lineTo(cx + 90, cy + 180);
        ctx.bezierCurveTo(cx + 110, cy + 80, cx + 100, cy, cx + 95, cy - 60);
        ctx.fill();
        
        ctx.fillStyle = '#636e72';
        ctx.beginPath();
        ctx.moveTo(cx, cy - 170);
        ctx.bezierCurveTo(cx - 30, cy - 150, cx - 80, cy - 140, cx - 100, cy - 110);
        ctx.bezierCurveTo(cx - 60, cy - 130, cx - 20, cy - 120, cx, cy - 100);
        ctx.bezierCurveTo(cx + 20, cy - 120, cx + 60, cy - 130, cx + 100, cy - 110);
        ctx.bezierCurveTo(cx + 80, cy - 140, cx + 30, cy - 150, cx, cy - 170);
        ctx.fill();
    }
    
    drawFace(ctx, cx, cy) {
        const gradient = ctx.createRadialGradient(cx - 30, cy - 30, 10, cx, cy, 120);
        gradient.addColorStop(0, '#ffecd2');
        gradient.addColorStop(1, '#fcb69f');
        
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 110, 130, 0, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.strokeStyle = '#f8b195';
        ctx.lineWidth = 2;
        ctx.stroke();
    }
    
    drawNeck(ctx, cx, cy) {
        const gradient = ctx.createLinearGradient(cx - 30, cy + 100, cx + 30, cy + 100);
        gradient.addColorStop(0, '#fcb69f');
        gradient.addColorStop(0.5, '#ffecd2');
        gradient.addColorStop(1, '#fcb69f');
        
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.moveTo(cx - 35, cy + 120);
        ctx.lineTo(cx - 30, cy + 180);
        ctx.lineTo(cx + 30, cy + 180);
        ctx.lineTo(cx + 35, cy + 120);
        ctx.closePath();
        ctx.fill();
    }
    
    drawEyebrows(ctx, cx, cy, browHeight, exprData) {
        const offset = (browHeight + exprData.browOffset) * 20;
        
        ctx.strokeStyle = '#2d3436';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        
        let leftControlY1 = cy - 55 - offset;
        let leftControlY2 = cy - 55 - offset;
        let rightControlY1 = cy - 55 - offset;
        let rightControlY2 = cy - 55 - offset;
        
        if (exprData.name === 'sad') {
            leftControlY1 -= 10;
            rightControlY2 -= 10;
        } else if (exprData.name === 'angry') {
            leftControlY1 += 10;
            rightControlY2 += 10;
        } else if (exprData.name === 'surprised') {
            leftControlY1 -= 15;
            leftControlY2 -= 15;
            rightControlY1 -= 15;
            rightControlY2 -= 15;
        }
        
        ctx.beginPath();
        ctx.moveTo(cx - 70, cy - 35 - offset);
        ctx.bezierCurveTo(
            cx - 55, leftControlY1,
            cx - 35, leftControlY2,
            cx - 20, cy - 40 - offset
        );
        ctx.stroke();
        
        ctx.beginPath();
        ctx.moveTo(cx + 20, cy - 40 - offset);
        ctx.bezierCurveTo(
            cx + 35, rightControlY1,
            cx + 55, rightControlY2,
            cx + 70, cy - 35 - offset
        );
        ctx.stroke();
    }
    
    drawEyes(ctx, cx, cy, eyeOpen, exprData, yaw, pitch) {
        const eyeY = cy + 10;
        const leftEyeX = cx - 45;
        const rightEyeX = cx + 45;
        
        const squintFactor = 1 - exprData.eyeSquint * 0.3;
        const eyeHeight = Math.max(5, 35 * eyeOpen * squintFactor);
        
        const irisOffsetX = yaw * 15;
        const irisOffsetY = pitch * 10;
        
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#2d3436';
        ctx.lineWidth = 3;
        
        this.drawEye(ctx, leftEyeX, eyeY, 30, eyeHeight, true, exprData, irisOffsetX, irisOffsetY);
        this.drawEye(ctx, rightEyeX, eyeY, 30, eyeHeight, false, exprData, irisOffsetX, irisOffsetY);
    }
    
    drawEye(ctx, x, y, width, height, isLeft, exprData, irisOffsetX, irisOffsetY) {
        ctx.beginPath();
        
        if (exprData.eyeCurvature > 0 && height > 15) {
            ctx.moveTo(x - width, y);
            ctx.quadraticCurveTo(x, y - height * 0.3, x + width, y);
            ctx.quadraticCurveTo(x, y + height * 0.5, x - width, y);
            ctx.closePath();
        } else if (exprData.eyeCurvature < 0 && height > 15) {
            ctx.moveTo(x - width, y);
            ctx.quadraticCurveTo(x, y + height * 0.3, x + width, y);
            ctx.quadraticCurveTo(x, y - height * 0.5, x - width, y);
            ctx.closePath();
        } else {
            ctx.ellipse(x, y, width, height, 0, 0, Math.PI * 2);
        }
        
        ctx.fill();
        ctx.stroke();
        
        if (height > 10) {
            const irisSize = height * 0.8;
            const pupilSize = irisSize * 0.5;
            const highlightSize = pupilSize * 0.4;
            
            const irisX = x + irisOffsetX;
            const irisY = y + irisOffsetY;
            
            const irisGradient = ctx.createRadialGradient(
                irisX, irisY, 0,
                irisX, irisY, irisSize
            );
            irisGradient.addColorStop(0, '#74b9ff');
            irisGradient.addColorStop(0.7, '#0984e3');
            irisGradient.addColorStop(1, '#2d3436');
            
            ctx.fillStyle = irisGradient;
            ctx.beginPath();
            ctx.arc(irisX, irisY, irisSize, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.fillStyle = '#2d3436';
            ctx.beginPath();
            ctx.arc(irisX, irisY, pupilSize, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
            ctx.beginPath();
            ctx.arc(irisX - 5, irisY - 8, highlightSize, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.beginPath();
            ctx.arc(irisX + 7, irisY + 5, highlightSize * 0.5, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.fillStyle = '#2d3436';
            const lashDir = isLeft ? -1 : 1;
            for (let i = -2; i <= 2; i++) {
                const lashX = x + i * 12;
                const lashY = y - height + 5;
                ctx.beginPath();
                ctx.moveTo(lashX, lashY);
                ctx.lineTo(lashX + lashDir * 3, lashY - 8);
                ctx.lineWidth = 2;
                ctx.stroke();
            }
        } else {
            ctx.strokeStyle = '#2d3436';
            ctx.lineWidth = 4;
            ctx.beginPath();
            if (exprData.eyeCurvature > 0) {
                ctx.moveTo(x - 25, y);
                ctx.quadraticCurveTo(x, y + 8, x + 25, y);
            } else {
                ctx.moveTo(x - 25, y);
                ctx.lineTo(x + 25, y);
            }
            ctx.stroke();
        }
    }
    
    drawNose(ctx, cx, cy) {
        ctx.strokeStyle = '#f8b195';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        
        ctx.beginPath();
        ctx.moveTo(cx, cy + 35);
        ctx.quadraticCurveTo(cx + 8, cy + 55, cx, cy + 60);
        ctx.quadraticCurveTo(cx - 8, cy + 55, cx, cy + 35);
        ctx.stroke();
        
        ctx.fillStyle = 'rgba(248, 177, 149, 0.5)';
        ctx.beginPath();
        ctx.ellipse(cx - 6, cy + 58, 4, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(cx + 6, cy + 58, 4, 3, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    
    drawMouth(ctx, cx, cy, mouthOpen, exprData) {
        const mouthY = cy + 85;
        
        ctx.strokeStyle = '#d63031';
        ctx.fillStyle = '#ff7675';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        
        const width = 50;
        const maxHeight = 40;
        const height = mouthOpen * maxHeight;
        const curve = exprData.mouthCurve;
        
        if (exprData.name === 'happy' && mouthOpen < 0.4) {
            ctx.fillStyle = '#d63031';
            ctx.beginPath();
            ctx.moveTo(cx - width, mouthY);
            ctx.quadraticCurveTo(cx, mouthY + 25 + curve * 10, cx + width, mouthY);
            ctx.quadraticCurveTo(cx, mouthY + 10, cx - width, mouthY);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            
            ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
            ctx.beginPath();
            ctx.ellipse(cx, mouthY + 8, width * 0.5, 3, 0, 0, Math.PI * 2);
            ctx.fill();
        } else if (exprData.name === 'sad') {
            ctx.strokeStyle = '#d63031';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(cx - width * 0.8, mouthY + 5);
            ctx.quadraticCurveTo(cx, mouthY - 10, cx + width * 0.8, mouthY + 5);
            ctx.stroke();
        } else if (mouthOpen < 0.1) {
            ctx.beginPath();
            if (curve > 0) {
                ctx.moveTo(cx - width, mouthY);
                ctx.quadraticCurveTo(cx, mouthY + 10, cx + width, mouthY);
            } else if (curve < 0) {
                ctx.moveTo(cx - width * 0.8, mouthY + 5);
                ctx.quadraticCurveTo(cx, mouthY - 5, cx + width * 0.8, mouthY + 5);
            } else {
                ctx.moveTo(cx - width, mouthY);
                ctx.quadraticCurveTo(cx, mouthY + 5, cx + width, mouthY);
            }
            ctx.stroke();
        } else if (mouthOpen < 0.4) {
            ctx.beginPath();
            ctx.ellipse(cx, mouthY, width * (0.6 + mouthOpen * 0.4), height * 0.5, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#ff7675';
            ctx.fill();
            ctx.stroke();
            
            ctx.fillStyle = '#fab1a0';
            ctx.beginPath();
            ctx.ellipse(cx, mouthY - height * 0.15, width * 0.5, height * 0.1, 0, 0, Math.PI * 2);
            ctx.fill();
        } else {
            ctx.beginPath();
            ctx.ellipse(cx, mouthY, width, height * 0.6, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#2d3436';
            ctx.fill();
            ctx.strokeStyle = '#d63031';
            ctx.stroke();
            
            ctx.fillStyle = '#fab1a0';
            ctx.beginPath();
            ctx.ellipse(cx, mouthY - height * 0.3, width * 0.7, height * 0.2, 0, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(cx - width * 0.7, mouthY - height * 0.2);
            ctx.quadraticCurveTo(cx, mouthY - height * 0.45, cx + width * 0.7, mouthY - height * 0.2);
            ctx.lineTo(cx + width * 0.5, mouthY - height * 0.05);
            ctx.quadraticCurveTo(cx, mouthY - height * 0.25, cx - width * 0.5, mouthY - height * 0.05);
            ctx.closePath();
            ctx.fill();
        }
    }
    
    drawBlush(ctx, cx, cy, exprData) {
        const opacity = exprData.blushOpacity;
        ctx.fillStyle = `rgba(255, 150, 150, ${opacity})`;
        
        ctx.beginPath();
        ctx.ellipse(cx - 75, cy + 55, 25, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.beginPath();
        ctx.ellipse(cx + 75, cy + 55, 25, 15, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    
    setStatus(type, text) {
        const dot = document.querySelector('.status-dot');
        const statusText = document.getElementById('statusText');
        
        dot.className = 'status-dot ' + type;
        statusText.textContent = text;
    }
    
    stop() {
        this.isTracking = false;
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
        }
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.vtuberApp = new VTuberApp();
});

window.addEventListener('beforeunload', () => {
    if (window.vtuberApp) {
        window.vtuberApp.stop();
    }
});
