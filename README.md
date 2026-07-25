# Sign Language interpreted Chatbot

An interactive, responsive, and visually stunning web application that captures hand gestures in real-time via the webcam, translates them into typed words, and enters them into a multi-personality chatbot prompt.

---

## 🎯 Objective
The primary objective of this project is to bridge the accessibility gap in human-computer interaction by allowing users to communicate with AI models using sign language. By interpreting hand gestures locally on the client-side, the app provides a real-time visual-to-text interface, enabling seamless, gesture-driven prompt engineering.

---

## ✨ Features
- **Real-Time Hand Tracking**: Uses MediaPipe to track 21 hand joints at 60 FPS directly in the browser.
- **Glowing Neon skeletal Overlay**: Interactive canvas mapping of the hand skeleton with custom neon colors.
- **11-Gesture Visual Vocabulary**: Interprets actions and words like `hello`, `yes`, `no`, `I`, `like`, `what`, `help`, `awesome`, along with special utility signs (`Space` 🖐️, `Clear` ✊, and `Send` 👌).
- **Stabilized Input Mechanics**: 
  - **Hold-to-Confirm**: Gestures must be held for 15 frames (~500ms) with a circular progress loading overlay before typing.
  - **Insertion Cooldown**: A 1.5-second cooldown timer is enforced after every word input to prevent duplicates.
- **Fist-to-Delete (Clear)**: Employs a closed fist (✊) gesture to delete the previous word (backspace). Holding the fist clears the entire text field.
- **Multi-Agent Personality Simulator**: Chat with three distinct agents—**Aura** (AI Companion), **Leo** (Sign Language Expert), and **Nova** (Creative Storyteller)—featuring streaming typing animations.
- **Text-to-Speech (TTS)**: Reads AI replies aloud for enhanced accessibility.
- **100% Offline & Private**: All WebAssembly assets and the AI model are self-hosted locally to prevent CORS, network latency, or external connectivity errors.

---

## 💻 Tech Stack
- **Framework**: [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- **Build Tool**: [Vite](https://vite.dev/)
- **AI Tracking Engine**: [Google MediaPipe Tasks-Vision](https://developers.google.com/mediapipe/solutions/vision/hand_landmarker)
- **Styling**: Vanilla CSS (Modern CSS variables, Glassmorphism, Neon filters, responsive grid)
- **Icons**: [Lucide React](https://lucide.dev/)
- **Accessibility**: Web Speech API (SpeechSynthesis)

---

## 📂 Directory Structure
```
Sign-language-AI/
├── public/
│   ├── wasm/                     # Local WebAssembly binary files for MediaPipe
│   │   ├── vision_wasm_internal.js
│   │   └── vision_wasm_internal.wasm
│   ├── hand_landmarker.task      # Local Hand Landmarker model file (7.8 MB)
│   ├── icons.svg                 # UI Icon sprite sheet
│   └── favicon.svg
├── src/
│   ├── assets/                   # Static design assets
│   ├── utils/
│   │   └── GestureInterpreter.ts # Gesture classification logic & dictionary
│   ├── App.tsx                   # Main layout, webcam stream, canvas overlay, and chatbot logic
│   ├── App.css                   # Custom style overrides
│   ├── index.css                 # Core CSS design system (Theme colors, animations, glassmorphism)
│   ├── main.tsx                  # React DOM mount point
│   └── vite-env.d.ts             # Vite typescript environment
├── index.html                    # Application main entry point
├── package.json                  # Dependencies and scripts
├── tsconfig.json                 # TypeScript compiler configuration
└── vite.config.ts                # Vite bundler configurations
```

---

## 🛠️ Implementation Steps
1. **Project Initialization**: Scaffolded the template using Vite with React and TypeScript, setting up a clean foundation.
2. **Gesture Heuristics Engine**: Created rule-based calculations in `GestureInterpreter.ts` comparing 3D Euclidean distances of joint nodes (e.g. comparing tip-to-knuckle distances against base-to-knuckle scales) to detect curls and finger extensions independently of scale or camera distance.
3. **Stale Closure Mitigation**: Synchronized React state updates (like pause, cooldown, and text) to persistent `useRef` states, ensuring the recursive `requestAnimationFrame` render loop always reads the latest values.
4. **Camera & Canvas Overlay**: Established the user webcam capture stream and bound an overlay `<canvas>` to draw connections and nodes using colored shadow glows.
5. **Interactive Feedback States**: Designed the hold circular progress indicator and cooldown timer overlay to make gesture input highly intuitive.
6. **Chatbot Interface & Agent Personalities**: Coded local streaming responses, context keyword-matching replies, and Web Speech synthesis for the chatbot panel.
7. **Offline Asset Hosting**: Downloaded the HandLandmarker model file and WASM runtime directly into `public/` to bypass CORS issues and secure network connections.

---

## 🚀 Installation & Local Run

### Prerequisites
Make sure you have [Node.js](https://nodejs.org/) (v18 or higher) installed.

### 1. Install Project Dependencies
In your project directory, install the required packages:
```bash
npm install
```

### 2. Start the Local Server
Launch the Vite development server:
```bash
npm run dev
```

### 3. Open the Application
Navigate to the local URL (default is `http://localhost:5173`) in a browser:
- Ensure your browser context is secure (`localhost` or `HTTPS`).
- Grant camera permissions when prompted.
- Position your hand in the camera scanner and start signing!

---

## ✍️ Author
**Gayatri**  
*Developer & Accessibility advocate.*
