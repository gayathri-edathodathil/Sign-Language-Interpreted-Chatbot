import React, { useEffect, useRef, useState } from 'react';
import {
  FilesetResolver,
  HandLandmarker,
  type Landmark
} from '@mediapipe/tasks-vision';
import {
  Video,
  VideoOff,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  Play,
  Pause,
  MessageSquare,
  Sparkles,
  BookOpen,
  RefreshCw,
  Info,
  Lightbulb
} from 'lucide-react';
import {
  interpretHandGesture,
  GESTURE_DICTIONARY,
  type GestureType,
  type GestureResult
} from './utils/GestureInterpreter';

interface Message {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: Date;
  isStreaming?: boolean;
}

type PersonalityType = 'assistant' | 'guide' | 'writer';

interface PersonalityDetails {
  name: string;
  role: string;
  avatar: string;
  greeting: string;
}

const PERSONALITIES: Record<PersonalityType, PersonalityDetails> = {
  assistant: {
    name: 'Aura',
    role: 'AI Companion',
    avatar: '✨',
    greeting: 'Hello! I am Aura, your gesture-enabled AI companion. Spell out words using hand signs, or type them in. How can I assist you today?',
  },
  guide: {
    name: 'Leo',
    role: 'Sign Language Expert',
    avatar: '🤟',
    greeting: 'Welcome! I am Leo, your Sign Language Guide. I can help you test your gestures and explain how to sign words. Try Thumbs Up 👍 for "Yes", Fist ✊ to delete, or OK sign 👌 to send!',
  },
  writer: {
    name: 'Nova',
    role: 'Creative Muse',
    avatar: '🔮',
    greeting: 'Greetings, traveler of gestures. I am Nova. Show me your hand signs and I shall spin stories, poetry, and philosophy from your words. What shall we co-create?',
  },
};

export default function App() {
  // Model and Video State
  const [modelStatus, setModelStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [isInterpreterPaused, setIsInterpreterPaused] = useState<boolean>(false);
  const [sensitivity, setSensitivity] = useState<number>(0.85); // Calibration scaling factor

  // Active Detection State
  const [detectedGesture, setDetectedGesture] = useState<GestureResult>({
    gesture: 'NONE',
    confidence: 0,
    description: 'Initializing camera...',
    emoji: '❓',
  });
  const [holdFrames, setHoldFrames] = useState<number>(0);
  const [cooldownGesture, setCooldownGesture] = useState<GestureType>('NONE');
  const [cooldownRemaining, setCooldownRemaining] = useState<number>(0); // Cooldown percentage
  const [gestureHistory, setGestureHistory] = useState<string[]>([]);

  // Prompt and Chat State
  const [promptText, setPromptText] = useState<string>('');
  const [chatHistory, setChatHistory] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'ai',
      text: PERSONALITIES.assistant.greeting,
      timestamp: new Date(),
    },
  ]);
  const [isAiTyping, setIsAiTyping] = useState<boolean>(false);
  const [personality, setPersonality] = useState<PersonalityType>('assistant');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(false);

  // Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const requestRef = useRef<number | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const lastActiveGestureRef = useRef<GestureType>('NONE');

  // Sync Refs to prevent React stale closures in recursive requestAnimationFrame
  const isInterpreterPausedRef = useRef(isInterpreterPaused);
  useEffect(() => { isInterpreterPausedRef.current = isInterpreterPaused; }, [isInterpreterPaused]);

  const cooldownGestureRef = useRef(cooldownGesture);
  useEffect(() => { cooldownGestureRef.current = cooldownGesture; }, [cooldownGesture]);

  const promptTextRef = useRef(promptText);
  useEffect(() => { promptTextRef.current = promptText; }, [promptText]);

  const sensitivityRef = useRef(sensitivity);
  useEffect(() => { sensitivityRef.current = sensitivity; }, [sensitivity]);

  const personalityRef = useRef(personality);
  useEffect(() => { personalityRef.current = personality; }, [personality]);

  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => { soundEnabledRef.current = soundEnabled; }, [soundEnabled]);

  const ttsEnabledRef = useRef(ttsEnabled);
  useEffect(() => { ttsEnabledRef.current = ttsEnabled; }, [ttsEnabled]);

  const holdFramesRef = useRef(0);

  // Constants
  const FRAME_HOLD_THRESHOLD = 15; // Number of frames to hold a gesture (~500ms)
  const COOLDOWN_DURATION = 1500; // Cooldown between insertions in ms

  // Load MediaPipe HandLandmarker Model
  useEffect(() => {
    async function loadModel() {
      try {
        setModelStatus('loading');
        const vision = await FilesetResolver.forVisionTasks('/wasm');
        const landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
        });
        handLandmarkerRef.current = landmarker;
        setModelStatus('ready');
      } catch (err) {
        console.error('Failed to load MediaPipe HandLandmarker:', err);
        setModelStatus('error');
        setErrorMessage('Failed to download the Hand Landmarker model files.');
      }
    }
    loadModel();

    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, []);

  // Handle personality changes
  useEffect(() => {
    setChatHistory([
      {
        id: `welcome-${personality}`,
        sender: 'ai',
        text: PERSONALITIES[personality].greeting,
        timestamp: new Date(),
      },
    ]);
  }, [personality]);

  // Scroll to bottom of chat
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory, isAiTyping]);

  // Start Camera
  const startCamera = async () => {
    console.log("startCamera called. videoRef:", videoRef.current);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error(
          "Your browser or context does not support camera access. " +
          "Note: Camera access requires a secure origin (HTTPS or localhost)."
        );
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { 
          width: { ideal: 640 }, 
          height: { ideal: 480 },
          facingMode: 'user' 
        },
        audio: false
      });
      
      console.log("Got stream successfully:", stream);

      // Helper to attach stream to video element
      const attachStream = () => {
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.onloadedmetadata = () => {
            video.play()
              .then(() => {
                console.log("Video started playing");
                setIsCameraActive(true);
                if (requestRef.current) cancelAnimationFrame(requestRef.current);
                requestRef.current = requestAnimationFrame(detectionLoop);
              })
              .catch(e => {
                console.error("Video play failed:", e);
                alert("Webcam play failed: " + e.message);
              });
          };
          return true;
        }
        return false;
      };

      if (!attachStream()) {
        console.warn("videoRef.current is null, scheduling retry...");
        let retries = 0;
        const interval = setInterval(() => {
          retries++;
          if (attachStream() || retries > 10) {
            clearInterval(interval);
          }
        }, 100);
      }

    } catch (err: any) {
      console.error('Error opening webcam:', err);
      alert(`Webcam Access Error: ${err.name || 'Error'}\nMessage: ${err.message || err}\n\nPlease check your browser's site settings and ensure you are on http://localhost or https://`);
    }
  };

  // Stop Camera
  const stopCamera = () => {
    if (requestRef.current) {
      cancelAnimationFrame(requestRef.current);
    }
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setDetectedGesture({
      gesture: 'NONE',
      confidence: 0,
      description: 'Camera Stopped',
      emoji: '📷',
    });
    setHoldFrames(0);
    clearCanvas();
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  // Play interface sounds
  const playSound = (type: 'tick' | 'success' | 'delete' | 'send') => {
    if (!soundEnabledRef.current) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === 'tick') {
        osc.frequency.setValueAtTime(440, audioCtx.currentTime); // A4
        gain.gain.setValueAtTime(0.02, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.05);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.05);
      } else if (type === 'success') {
        osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, audioCtx.currentTime + 0.08); // E5
        gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.2);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.2);
      } else if (type === 'delete') {
        osc.frequency.setValueAtTime(293.66, audioCtx.currentTime); // D4
        osc.frequency.setValueAtTime(220, audioCtx.currentTime + 0.1); // A3
        gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.25);
      } else if (type === 'send') {
        osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
        osc.frequency.setValueAtTime(783.99, audioCtx.currentTime + 0.06); // G5
        osc.frequency.setValueAtTime(1046.5, audioCtx.currentTime + 0.12); // C6
        gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.35);
      }
    } catch (e) {
      // AudioContext blocks sometimes, fail silently
    }
  };

  // Text to speech helper
  const speakText = (text: string) => {
    if (!ttsEnabledRef.current) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      // Select a nice voice if available
      const voices = window.speechSynthesis.getVoices();
      const preferredVoice = voices.find(v => v.name.includes('Google') || v.name.includes('Natural'));
      if (preferredVoice) utterance.voice = preferredVoice;
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('TTS Speech Synthesis failed', e);
    }
  };

  // Process Hand gestures and update input prompt
  const executeGestureAction = (gesture: GestureType) => {
    playSound('success');

    // Add to history list
    setGestureHistory((prev) => [gesture, ...prev.slice(0, 7)]);

    if (gesture === 'CLEAR') {
      // Fist gesture - Delete last word
      setPromptText((prev) => {
        const trimmed = prev.trimEnd();
        const lastSpaceIdx = trimmed.lastIndexOf(' ');
        if (lastSpaceIdx === -1) {
          playSound('delete');
          return ''; // Only one word, clear everything
        }
        playSound('delete');
        return trimmed.substring(0, lastSpaceIdx) + ' ';
      });
    } else if (gesture === 'SPACE') {
      setPromptText((prev) => {
        if (prev.endsWith(' ') || prev === '') return prev;
        return prev + ' ';
      });
    } else if (gesture === 'SEND') {
      // OK sign - submit prompt
      handleSendPrompt();
    } else {
      // Regular words (HELLO, YES, NO, etc.)
      const wordObj = GESTURE_DICTIONARY.find((g) => g.gesture === gesture);
      if (wordObj) {
        setPromptText((prev) => {
          // If the prompt is empty, just insert the word
          if (prev === '') return wordObj.word;
          // If prompt ends with a space, append word, else append space + word
          if (prev.endsWith(' ')) return prev + wordObj.word;
          return prev + ' ' + wordObj.word;
        });
      }
    }
  };

  // The central detection loop running at requestAnimationFrame rate
  const detectionLoop = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const landmarker = handLandmarkerRef.current;

    if (!video || !canvas || !landmarker || video.paused || video.ended) {
      requestRef.current = requestAnimationFrame(detectionLoop);
      return;
    }

    // Only detect if video has data (readyState >= 2, i.e. HAVE_CURRENT_DATA or higher)
    if (video.readyState >= 2) {
      try {
        const now = performance.now();
        const results = landmarker.detectForVideo(video, now);

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          // Process landmarks
          if (results.landmarks && results.landmarks.length > 0) {
            const landmarks = results.landmarks[0]; // Take the first detected hand

            // Render Hand connections visually on the canvas
            drawHandMesh(ctx, landmarks, canvas.width, canvas.height);

            // Evaluate gestures if not paused
            if (!isInterpreterPausedRef.current) {
              const evaluation = interpretHandGesture(landmarks as Landmark[]);

              setDetectedGesture(evaluation);

              // Cooldown logic
              if (cooldownGestureRef.current !== 'NONE') {
                // Wait until they transition away from the cooldown gesture or cooldown expires
                if (evaluation.gesture !== cooldownGestureRef.current) {
                  // If they changed the sign, remove cooldown
                  setCooldownGesture('NONE');
                  setCooldownRemaining(0);
                }
              } else {
                // Holding detection logic
                if (evaluation.gesture !== 'NONE') {
                  if (evaluation.gesture === lastActiveGestureRef.current) {
                    // Increment frames hold
                    const nextHold = holdFramesRef.current + 1;
                    holdFramesRef.current = nextHold;
                    setHoldFrames(nextHold);

                    // Sound tick at regular holding intervals
                    if (nextHold % 4 === 0 && nextHold < FRAME_HOLD_THRESHOLD) {
                      playSound('tick');
                    }

                    if (nextHold >= FRAME_HOLD_THRESHOLD) {
                      // Trigger Action!
                      executeGestureAction(evaluation.gesture);

                      // Clear hold counter
                      holdFramesRef.current = 0;
                      setHoldFrames(0);

                      // Set cooldown to prevent immediate repeat
                      setCooldownGesture(evaluation.gesture);
                      setCooldownRemaining(100);

                      // Start a timer to fade cooldown
                      const cooldownStart = Date.now();
                      const timer = setInterval(() => {
                        const elapsed = Date.now() - cooldownStart;
                        const rem = Math.max(0, 100 - (elapsed / COOLDOWN_DURATION) * 100);
                        setCooldownRemaining(rem);
                        if (rem === 0) {
                          setCooldownGesture('NONE');
                          clearInterval(timer);
                        }
                      }, 50);
                    }
                  } else {
                    // Reset hold frames if they changed gesture
                    holdFramesRef.current = 0;
                    setHoldFrames(0);
                    lastActiveGestureRef.current = evaluation.gesture;
                  }
                } else {
                  holdFramesRef.current = 0;
                  setHoldFrames(0);
                  lastActiveGestureRef.current = 'NONE';
                }
              }
            }
          } else {
            // No hand detected
            setDetectedGesture({
              gesture: 'NONE',
              confidence: 0,
              description: 'Searching for hand...',
              emoji: '🔍',
            });
            holdFramesRef.current = 0;
            setHoldFrames(0);
            lastActiveGestureRef.current = 'NONE';
          }
        }
      } catch (err) {
        console.error("Error running hand detection frame:", err);
      }
    }

    requestRef.current = requestAnimationFrame(detectionLoop);
  };

  // Draw custom skeletal connections with neon styling
  const drawHandMesh = (
    ctx: CanvasRenderingContext2D,
    landmarks: { x: number; y: number }[],
    width: number,
    height: number
  ) => {
    // Connections mapping
    const connections = [
      // Thumb
      [0, 1], [1, 2], [2, 3], [3, 4],
      // Index
      [0, 5], [5, 6], [6, 7], [7, 8],
      // Middle
      [0, 9], [9, 10], [10, 11], [11, 12],
      // Ring
      [0, 13], [13, 14], [14, 15], [15, 16],
      // Pinky
      [0, 17], [17, 18], [18, 19], [19, 20],
      // Palm base connections
      [5, 9], [9, 13], [13, 17],
    ];

    // Set styling for connections (neon cyan glow)
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#06b6d4';
    ctx.shadowColor = '#06b6d4';
    ctx.shadowBlur = 8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    connections.forEach(([start, end]) => {
      const pStart = landmarks[start];
      const pEnd = landmarks[end];
      if (pStart && pEnd) {
        ctx.beginPath();
        ctx.moveTo(pStart.x * width, pStart.y * height);
        ctx.lineTo(pEnd.x * width, pEnd.y * height);
        ctx.stroke();
      }
    });

    // Draw joints (white center with neon violet glow)
    ctx.shadowColor = '#7c3aed';
    ctx.shadowBlur = 10;
    landmarks.forEach((p, idx) => {
      // Draw fingertip markers larger
      const isTip = [4, 8, 12, 16, 20].includes(idx);
      ctx.fillStyle = isTip ? '#a78bfa' : '#ffffff';
      ctx.strokeStyle = '#7c3aed';
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.arc(p.x * width, p.y * height, isTip ? 6 : 4, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    });

    // Reset shadow
    ctx.shadowBlur = 0;
  };

  // Simulated Chatbot responses with AI personality and context awareness
  const getSimulatedAiResponse = (prompt: string, type: PersonalityType): string => {
    const words = prompt.toLowerCase().trim().split(/\s+/);


    const greetings = ['hello', 'hi', 'hey', 'greetings', 'yo'];
    const helps = ['help', 'assist', 'support'];
    const agreements = ['yes', 'yeah', 'agree', 'correct', 'ok'];
    const denials = ['no', 'nope', 'disagree', 'cancel'];
    const likes = ['like', 'love', 'awesome', 'good', 'nice'];
    const questions = ['what', 'why', 'how', 'who', 'where'];

    const matchedGreet = words.find(w => greetings.includes(w));
    const matchedHelp = words.find(w => helps.includes(w));
    const matchedAgree = words.find(w => agreements.includes(w));
    const matchedDeny = words.find(w => denials.includes(w));
    const matchedLike = words.find(w => likes.includes(w));
    const matchedQuest = words.find(w => questions.includes(w));

    if (type === 'assistant') {
      if (matchedGreet) return 'Hello there! It is great to connect with you via sign language. How can I help you today?';
      if (matchedHelp) return 'I am here to help. You can input multiple sign gestures. For example, sign "I" + "LIKE" + "HELP" to form a complete request.';
      if (matchedAgree) return 'Fantastic! I am glad we are on the same page. What should we discuss next?';
      if (matchedDeny) return 'I understand. Let us change direction. What would you like to build or discuss?';
      if (matchedLike) return 'Thank you! I appreciate the positive feedback. I am enjoying interpreting your signs in real-time!';
      if (matchedQuest) return 'That is a great question! Sign language interpretation lets us bridge gaps in accessibility. Would you like to explore more?';
      return `You entered: "${prompt}". I understand this prompt was composed entirely using hand signs! That is incredible. What else would you like to express?`;
    }

    if (type === 'guide') {
      if (matchedGreet) return 'Hello! Your victory gesture (✌️) was recognized cleanly! Try another gesture, like the OK sign (👌) to send me a message.';
      if (matchedHelp) return 'Need help? Here are the gesture guides: Thumbs Up 👍 maps to "yes", Pinky Up 🤙 maps to "help", and Fist ✊ is your backspace button.';
      if (matchedAgree) return 'Thumbs Up detected successfully. This is a very clean gesture. It helps me verify that the HandLandmarker model is fully calibrated.';
      if (matchedDeny) return 'Thumbs Down detected. Use this to cancel or signify rejection in your prompts. How does the camera responsiveness feel?';
      if (matchedLike) return 'Excellent! L-Sign (🤟) recognized. Did you know you can customize these gestures in the source code to suit different regional signs?';
      if (matchedQuest) return 'What is the W-sign? In standard ASL, it is three fingers raised. In this web app, it registers as "what" to help construct questions!';
      return `Gesture test received: "${prompt}". Your signs look clear! Try raising all fingers for a "Space" or make a fist "Clear" to modify the words.`;
    }

    // Creative Muse / Writer
    if (type === 'writer') {
      if (matchedGreet) return 'Ah, a greeting cast in the air like visual poetry! Hello, traveler. What stories shall we spin from the whispers of your hands?';
      if (matchedHelp) return 'A silent plea for guidance... I hear you. Let us paint a landscape of words together to illuminate your path.';
      if (matchedAgree) return 'A simple agreement, yet it holds the weight of stars. "Yes" is the foundation of all creation. Let us build upon it.';
      if (matchedDeny) return 'A refusal, a shadow, a boundaries drawn. "No" is a powerful spell. What path shall we decline to tread?';
      if (matchedLike) return 'Praise of light! You sign of appreciation, and the stars glow brighter. The heartbeat of our story quickens.';
      if (matchedQuest) return 'A question rises from the depths of the screen, floating like mist. "What" is the door to infinite worlds. Let us step through.';
      return `From the signs "${prompt}", a vision rises: "Hands move through the dark, spelling secrets in lines of neon light, creating a bridge between thought and machine." Speak more, visual guide!`;
    }

    return 'Interpretation completed.';
  };

  // Submit Prompt to AI Chatbot
  const handleSendPrompt = () => {
    const textToSend = promptTextRef.current.trim();
    if (!textToSend) return;

    const userMsgId = Date.now().toString();

    // 1. Add User Message
    const userMessage: Message = {
      id: userMsgId,
      sender: 'user',
      text: textToSend,
      timestamp: new Date(),
    };

    setChatHistory((prev) => [...prev, userMessage]);
    setPromptText(''); // Clear input
    playSound('send');

    // 2. Simulate AI stream typing response
    setIsAiTyping(true);
    const aiMsgId = (Date.now() + 1).toString();
    const rawResponse = getSimulatedAiResponse(textToSend, personalityRef.current);

    let currentLength = 0;
    const aiMessage: Message = {
      id: aiMsgId,
      sender: 'ai',
      text: '',
      timestamp: new Date(),
      isStreaming: true,
    };

    setChatHistory((prev) => [...prev, aiMessage]);

    const interval = setInterval(() => {
      currentLength += Math.min(3, rawResponse.length - currentLength);
      const partialText = rawResponse.substring(0, currentLength);

      setChatHistory((prev) =>
        prev.map((msg) =>
          msg.id === aiMsgId ? { ...msg, text: partialText } : msg
        )
      );

      if (currentLength >= rawResponse.length) {
        clearInterval(interval);
        setChatHistory((prev) =>
          prev.map((msg) =>
            msg.id === aiMsgId ? { ...msg, isStreaming: false } : msg
          )
        );
        setIsAiTyping(false);
        speakText(rawResponse);
      }
    }, 30);
  };

  // Handle keyboard submit
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendPrompt();
    }
  };

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <div className="logo-container">
          <div className="logo-icon">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="logo-text">SignAI Chat</h1>
            <p className="text-xs text-slate-400">Real-time Gesture Prompter</p>
          </div>
        </div>

        <div className="system-status">
          <div className="status-indicator">
            <span
              className={`status-dot ${
                modelStatus === 'ready'
                  ? 'active'
                  : modelStatus === 'loading'
                  ? 'loading'
                  : 'inactive'
              }`}
            ></span>
            <span>
              {modelStatus === 'ready'
                ? 'Model Ready'
                : modelStatus === 'loading'
                ? 'Downloading Model...'
                : `Model Error: ${errorMessage}`}
            </span>
          </div>

          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="btn-secondary"
            title={soundEnabled ? 'Disable Sounds' : 'Enable Sounds'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Grid */}
      <div className="main-grid">
        {/* Left Panel: Camera & Interpreter */}
        <div className="glass-panel">
          <div className="panel-header">
            <div className="panel-title">
              <Video className="w-5 h-5 text-violet-400" />
              <h2>Gesture Scanner</h2>
            </div>
            <div className="webcam-controls">
              {isCameraActive ? (
                <>
                  <button
                    onClick={() => setIsInterpreterPaused(!isInterpreterPaused)}
                    className={`btn-secondary ${isInterpreterPaused ? '' : 'active'}`}
                  >
                    {isInterpreterPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    {isInterpreterPaused ? 'Resume Scan' : 'Scanning'}
                  </button>
                  <button onClick={stopCamera} className="btn-secondary">
                    <VideoOff className="w-4 h-4 text-rose-400" />
                    Stop Camera
                  </button>
                </>
              ) : (
                <button
                  onClick={startCamera}
                  className="btn-secondary active"
                >
                  <Video className="w-4 h-4" />
                  Start Camera
                </button>
              )}
            </div>
          </div>

          <div className="panel-body">
            {/* Webcam / Canvas container */}
            <div className="video-wrapper">
              <video
                ref={videoRef}
                className="webcam-stream"
                playsInline
                muted
                style={{ display: isCameraActive ? 'block' : 'none' }}
              />
              <canvas
                ref={canvasRef}
                width="640"
                height="480"
                className="overlay-canvas"
                style={{ display: isCameraActive ? 'block' : 'none' }}
              />

              {!isCameraActive && (
                <div className="video-placeholder">
                  <div className="video-placeholder-icon">
                    <Video className="w-8 h-8" />
                  </div>
                  <h3>Webcam Disabled</h3>
                  <p className="text-sm max-w-xs">
                    Start the camera to begin scanning and interpreting hand gestures in real-time.
                  </p>

                  {modelStatus === 'loading' && (
                    <p className="text-xs text-amber-400 max-w-xs bg-amber-950/20 border border-amber-900/40 p-2 rounded mt-2">
                      ⏳ Hand Tracking AI model is downloading. You can activate the camera now; scans will begin once loading completes.
                    </p>
                  )}
                  {modelStatus === 'error' && (
                    <p className="text-xs text-rose-400 max-w-xs bg-rose-950/20 border border-rose-900/40 p-2 rounded mt-2">
                      ⚠️ AI model failed to load. Webcam feed remains active, but sign interpreter will be unavailable.
                    </p>
                  )}
                  {modelStatus === 'ready' && (
                    <p className="text-xs text-emerald-400 max-w-xs bg-emerald-950/20 border border-emerald-900/40 p-2 rounded mt-2">
                      ✅ Hand Tracking AI model is fully loaded and ready!
                    </p>
                  )}

                  <button
                    onClick={startCamera}
                    className="submit-btn mt-2"
                  >
                    Activate Camera
                  </button>
                </div>
              )}

              {/* Cooldown overlay visual indicator */}
              {cooldownGesture !== 'NONE' && (
                <div className="cooldown-overlay">
                  <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
                  <span className="font-semibold text-cyan-300">
                    Cooldown: {cooldownGesture}
                  </span>
                  <div
                    className="h-1 bg-cyan-500 rounded-full transition-all duration-75"
                    style={{ width: `${cooldownRemaining}%`, minWidth: '80px' }}
                  ></div>
                </div>
              )}
            </div>

            {/* Active Gesture HUD */}
            <div className="active-detection-card">
              <div className="detection-emoji">{detectedGesture.emoji}</div>
              <div className="detection-details">
                <span className="detection-label">Active Gesture</span>
                <div className="detection-val">
                  {detectedGesture.gesture}
                  {detectedGesture.confidence > 0 && (
                    <span className="detection-confidence">
                      {Math.round(detectedGesture.confidence * 100)}%
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {detectedGesture.description}
                </p>
              </div>

              {/* Hold Progress loader */}
              {isCameraActive && !isInterpreterPaused && detectedGesture.gesture !== 'NONE' && cooldownGesture === 'NONE' && (
                <div className="hold-progress-container" title="Hold gesture to input">
                  <svg className="hold-progress-svg">
                    <circle className="hold-progress-bg" cx="28" cy="28" r="22"></circle>
                    <circle
                      className="hold-progress-bar"
                      cx="28"
                      cy="28"
                      r="22"
                      strokeDasharray="138"
                      strokeDashoffset={138 - (138 * Math.min(holdFrames, FRAME_HOLD_THRESHOLD)) / FRAME_HOLD_THRESHOLD}
                    ></circle>
                  </svg>
                  <span className="absolute text-xs font-mono font-semibold">
                    {Math.round((Math.min(holdFrames, FRAME_HOLD_THRESHOLD) / FRAME_HOLD_THRESHOLD) * 100)}%
                  </span>
                </div>
              )}
            </div>

            {/* Sensitivity Calibration Slider */}
            <div className="slider-container">
              <div className="slider-label">
                <span>Interpreter Sensitivity</span>
                <span className="font-mono text-xs">{Math.round(sensitivity * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="1.5"
                step="0.05"
                value={sensitivity}
                onChange={(e) => setSensitivity(parseFloat(e.target.value))}
                className="slider-input"
              />
            </div>
          </div>
        </div>

        {/* Right Panel: Chatbot */}
        <div className="glass-panel">
          <div className="panel-header">
            <div className="panel-title">
              <MessageSquare className="w-5 h-5 text-cyan-400" />
              <h2>Chatbot Interface</h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Agent:</span>
              <select
                value={personality}
                onChange={(e) => setPersonality(e.target.value as PersonalityType)}
                className="chatbot-personality"
              >
                <option value="assistant">Aura (Assistant)</option>
                <option value="guide">Leo (Gesture Guide)</option>
                <option value="writer">Nova (Creative Muse)</option>
              </select>
            </div>
          </div>

          <div className="panel-body">
            {/* Chat History */}
            <div className="chat-history">
              {chatHistory.map((msg) => (
                <div key={msg.id} className={`chat-message ${msg.sender}`}>
                  <div className="message-avatar">
                    {msg.sender === 'user' ? '👤' : PERSONALITIES[personality].avatar}
                  </div>
                  <div className="message-bubble">
                    <p>{msg.text}</p>
                    {msg.isStreaming && (
                      <div className="typing-indicator mt-1">
                        <div className="typing-dot"></div>
                        <div className="typing-dot"></div>
                        <div className="typing-dot"></div>
                      </div>
                    )}
                    <span className="message-time">
                      {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  {msg.sender === 'ai' && !msg.isStreaming && (
                    <button
                      onClick={() => {
                        setTtsEnabled(true);
                        speakText(msg.text);
                      }}
                      className="clear-input-btn self-end mb-4"
                      style={{ position: 'static', transform: 'none' }}
                      title="Read response aloud"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {isAiTyping && chatHistory[chatHistory.length - 1]?.sender === 'user' && (
                <div className="chat-message ai">
                  <div className="message-avatar">
                    {PERSONALITIES[personality].avatar}
                  </div>
                  <div className="message-bubble">
                    <div className="typing-indicator">
                      <div className="typing-dot"></div>
                      <div className="typing-dot"></div>
                      <div className="typing-dot"></div>
                    </div>
                  </div>
                </div>
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Prompt Input Section */}
            <div className="prompt-input-area">
              <div className="input-container-wrapper">
                <textarea
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    isCameraActive
                      ? "Interpret gestures here, or type manually..."
                      : "Start webcam to sign, or type a prompt here..."
                  }
                  className={`realtime-textarea ${
                    isCameraActive && detectedGesture.gesture !== 'NONE' && cooldownGesture === 'NONE'
                      ? 'gesture-updating'
                      : ''
                  }`}
                />
                {promptText && (
                  <button
                    onClick={() => {
                      setPromptText('');
                      playSound('delete');
                    }}
                    className="clear-input-btn"
                    title="Clear Prompt"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
              </div>

              <div className="input-controls">
                <div className="gesture-status-bar">
                  <Info className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Recent inputs:</span>
                  <div className="gesture-history-pills">
                    {gestureHistory.length === 0 ? (
                      <span className="text-xs text-slate-500 font-normal">None yet</span>
                    ) : (
                      gestureHistory.map((g, idx) => (
                        <span key={idx} className="history-pill">
                          {g}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <button
                  onClick={handleSendPrompt}
                  className="submit-btn"
                  disabled={!promptText.trim()}
                >
                  <Send className="w-4 h-4" />
                  Send
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Drawer: Gesture Guide */}
      <div className="glass-panel guide-panel">
        <div className="panel-header">
          <div className="panel-title">
            <BookOpen className="w-5 h-5 text-indigo-400" />
            <h2>Interactive Sign Language Dictionary & Gesture Guide</h2>
          </div>
        </div>
        <div className="panel-body">
          <div className="guide-grid">
            {GESTURE_DICTIONARY.map((item) => (
              <div key={item.gesture} className="guide-card">
                <div className="guide-emoji">{item.emoji}</div>
                <div className="guide-info">
                  <span className="guide-word">{item.word}</span>
                  <span className="guide-desc">{item.desc}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 mt-2 p-3 bg-indigo-950/20 border border-indigo-900/40 rounded-lg text-xs text-indigo-300">
            <Lightbulb className="w-4 h-4 flex-shrink-0" />
            <p>
              <strong>Tips for best scanning:</strong> Position your hand clearly in the center of the camera. Maintain good lighting. Hold a gesture steady until the progress indicator reaches 100% to input the word. Raise all fingers flat (Open Palm 🖐️) to add spaces, or curl all fingers (Closed Fist ✊) to delete the last word. Make the OK sign (👌) to instantly send the prompt!
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
