# VTuber 虚拟形象（高级版）

使用摄像头捕捉用户面部表情，驱动一个2D动漫角色的表情同步。

## 📋 项目简介

本项目是一个基于Web的VTuber虚拟形象应用，通过摄像头捕捉用户的面部表情（眼睛开合、嘴巴开合、眉毛角度），实时映射到一个可爱的2D动漫角色上，实现表情同步。

## ✨ 核心功能

### 基础功能
- **摄像头调用**：通过 `getUserMedia` 获取视频流
- **面部检测**：使用 Face-API.js 检测面部68个关键点
- **表情映射**：计算 EAR（眼睛纵横比）、MAR（嘴巴纵横比）等特征
- **角色绘制**：Canvas 2D 绘制动态动漫角色
- **性能优化**：帧率限制为10FPS，平滑滤波避免抖动
- **降级方案**：无摄像头时支持手动滑动条控制

### 高级功能
- **多表情状态机**：自动识别中性、高兴、悲伤、惊讶、生气五种表情
- **头部旋转倾斜跟随**：支持Yaw（左右转）、Pitch（低头抬头）、Roll（歪头）三种角度
- **动态表情渲染**：每种表情有独特的预设姿态（如高兴时眼睛弯成月牙形）
- **瞳孔追踪**：虹膜跟随头部旋转方向移动

## 🚀 快速开始

### 环境要求

- 现代浏览器（Chrome、Firefox、Edge等）
- 支持摄像头和媒体设备API
- 需要HTTPS或localhost环境

### 启动方式

由于涉及摄像头权限和模型加载，**必须使用HTTP服务器**，不能直接双击打开HTML文件。

#### 方式一：使用Python

```bash
# Python 3
python -m http.server 8000

# 然后访问 http://localhost:8000
```

#### 方式二：使用Node.js

```bash
# 安装 http-server
npm install -g http-server

# 启动服务器
http-server -p 8000

# 然后访问 http://localhost:8000
```

#### 方式三：使用VS Code Live Server

1. 安装 VS Code 的 "Live Server" 扩展
2. 右键点击 `index.html`，选择 "Open with Live Server"
3. 浏览器自动打开

### 访问地址

启动后在浏览器访问：

```
http://localhost:8000
```

或 Live Server 默认端口：

```
http://127.0.0.1:5500
```

## 📁 项目结构

```
vtuber/
├── index.html      # 主页面
├── styles.css    # 样式文件
├── app.js        # 核心逻辑
└── README.md     # 本文档
```

## 🔧 核心代码解析

### 1. Face-API.js 模型加载

```javascript
// 加载 TinyFaceDetector（人脸检测）和 FaceLandmark68Net（面部特征点）
await faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl);
await faceapi.nets.faceLandmark68Net.loadFromUri(modelUrl);
```

- **TinyFaceDetector**：轻量级人脸检测模型，速度快
- **FaceLandmark68Net**：检测68个面部关键点

### 2. 表情计算 - EAR（眼睛纵横比）

```javascript
calculateEAR(eye) {
    const dist = (p1, p2) => Math.sqrt(
        Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2)
    );
    
    const v1 = dist(eye[1], eye[5]);
    const v2 = dist(eye[2], eye[4]);
    const h = dist(eye[0], eye[3]);
    
    return (v1 + v2) / (2 * h);
}
```

EAR 是判断眼睛开合程度的标准算法，当眨眼时EAR值会显著下降。

### 3. 平滑滤波

```javascript
this.smoothingFactor = 0.3;
this.smoothedEyeOpen += (normalizedEye - this.smoothedEyeOpen) * this.smoothingFactor;
```

使用**指数移动平均**进行平滑，有效减少检测抖动。

### 4. 帧率控制

```javascript
this.targetFPS = 10;
this.frameInterval = 1000 / this.targetFPS;

if (timestamp - this.lastFrameTime < this.frameInterval) return;
```

限制检测频率为10FPS，平衡性能和体验。

### 5. Canvas 角色绘制

角色由多个独立组件组成：

- **背景**：渐变背景 + 云朵装饰
- **头发**：贝塞尔曲线绘制长发和刘海
- **脸部**：径向渐变椭圆
- **眉毛**：随眉毛高度参数上下移动
- **眼睛**：包含虹膜、瞳孔、高光，支持完全闭合
- **嘴巴**：分闭合→微笑→大笑三种状态
- **腮红**：半透明椭圆

### 6. 多表情状态机

```javascript
// 表情参数配置
const params = {
    happy: {
        browOffset: 0.1,      // 眉毛微抬
        eyeSquint: 0.3,       // 眼睛眯起
        eyeCurvature: 0.5,    // 眼睛弯成月牙形
        mouthCurve: 1,        // 嘴巴上扬微笑
        blushOpacity: 0.7     // 腮红加深
    },
    sad: {
        browOffset: -0.3,     // 眉毛下垂
        eyeCurvature: -0.3,   // 眼睛下弯
        mouthCurve: -0.5      // 嘴角向下
    },
    surprised: {
        browOffset: 0.8,      // 眉毛高挑
        eyeSquint: -0.5,      // 眼睛睁大
        blushOpacity: 0.5
    },
    angry: {
        browOffset: -0.5,     // 眉毛压低
        mouthCurve: -0.3      // 嘴角紧绷
    }
};
```

| 表情 | 触发条件 | 视觉效果 |
|------|----------|----------|
| 😐 中性 | 默认状态 | 标准姿态 |
| 😊 高兴 | 嘴角上扬 > 0.3，嘴巴适中 | 眼睛弯成月牙，腮红加深 |
| 😢 悲伤 | 眉毛下垂，眼睛微闭，嘴角向下 | 眉毛内侧抬高，嘴角向下弯 |
| 😮 惊讶 | 眉毛高挑 + 眼睛睁大 + 嘴巴张开 | 眉毛大幅抬高，眼睛圆睁 |
| 😠 生气 | 眉毛压低，眼睛稍睁 | 眉毛向内侧下压 |

### 7. 头部姿态估计

```javascript
// 计算三个角度
const eyeDx = rightEyeCenter.x - leftEyeCenter.x;
const eyeDy = rightEyeCenter.y - leftEyeCenter.y;
this.headRoll = Math.atan2(eyeDy, eyeDx);  // 翻滚角（歪头）

const yawRatio = (noseCenterX - faceCenterX) / (faceWidth / 2);
this.headYaw = yawRatio * Math.PI / 3;  // 偏航角（左右转）

const pitchRatio = (noseCenterY - faceCenterY) / (faceHeight / 2);
this.headPitch = pitchRatio * Math.PI / 4;  // 俯仰角（低头抬头）

// 2D变换模拟3D效果
ctx.translate(centerX + yawOffsetX, centerY + pitchOffsetY);
ctx.rotate(roll);
ctx.scale(scaleX, 1);  // 水平缩放模拟侧面透视
```

### 8. 状态管理

| 状态 | 说明 |
|------|------|
| 准备就绪 | 模型未加载或未启动摄像头 |
| 跟踪中 | 摄像头正常运行 |
| 已暂停 | 用户暂停跟踪 |
| 错误 | 模型加载或摄像头访问失败 |

## 🎮 使用说明

1. **启动应用**：打开网页后等待模型加载（显示进度条）
2. **允许摄像头**：点击"启动摄像头"按钮，允许浏览器访问摄像头
3. **表情同步**：眨眼、张嘴、挑眉，角色会同步变化
4. **尝试表情**：
   - 微笑 → 角色眼睛弯成月牙形，嘴角上扬，脸红
   - 皱眉 + 嘴巴向下 → 角色显示悲伤表情
   - 挑眉 + 张大嘴巴 → 角色显示惊讶表情
   - 皱眉头 → 角色显示生气表情
5. **头部动作**：
   - 向左/右转头 → 角色头部跟随旋转，瞳孔向同侧移动
   - 低头/抬头 → 角色头部上下移动
   - 歪头 → 角色头部倾斜
6. **暂停/继续**：点击"暂停跟踪"可暂停表情同步
7. **手动模式**：勾选"启用手动模式"后，可用滑动条手动调整

## 🛡️ 降级方案

如果：
- 模型加载失败
- 无摄像头
- 摄像头权限被拒绝

应用会自动启用手动模式，用户可通过滑动条控制：
- 眼睛开合度
- 嘴巴开合度
- 眉毛高度

## 🔍 调试面板

右侧调试面板显示实时数据：
- **眼睛EAR**：眼睛纵横比（0.15-0.4）
- **嘴巴开合**：嘴巴纵横比（0-0.35）
- **眉毛角度**：归一化值（-1 到 1）
- **帧率**：当前检测帧率

## 📝 注意事项

1. **必须使用HTTP服务器**：直接打开HTML文件无法访问摄像头和加载模型
2. **首次加载较慢**：模型文件约10-20MB，首次加载需要下载
3. **摄像头权限**：浏览器会请求权限，必须允许
4. **光线条件**：良好的光线有助于更准确的检测
5. **正对摄像头**：人脸正对摄像头效果最佳

## 🔮 扩展建议

- 添加更多角色样式选择
- 集成背景切换功能
- 添加身体动作检测
- 支持录制和导出GIF
- 添加声音驱动（嘴型同步语音）

## 📦 技术栈

- **Face-API.js** (@vladmandic/face-api)
- **Canvas 2D**
- **WebRTC (getUserMedia)**
- **requestAnimationFrame**
