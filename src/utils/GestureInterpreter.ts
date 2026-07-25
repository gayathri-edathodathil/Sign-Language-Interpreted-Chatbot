export interface Landmark {
  x: number;
  y: number;
  z: number;
}

export type GestureType =
  | 'NONE'
  | 'CLEAR'    // Fist ✊
  | 'SPACE'    // Open Palm 🖐️
  | 'HELLO'    // Victory ✌️
  | 'YES'      // Thumbs Up 👍
  | 'NO'       // Thumbs Down 👎
  | 'I'        // Index Finger ☝️
  | 'SEND'     // OK Sign 👌
  | 'LIKE'     // L-Sign 🤟/custom L
  | 'HELP'     // Pinky Up 🤙/custom
  | 'WHAT'     // W-Sign (Index, Middle, Ring up)
  | 'AWESOME'; // Spiderman (Thumb, Index, Pinky up)

export interface GestureResult {
  gesture: GestureType;
  confidence: number;
  description: string;
  emoji: string;
}

// Helper to calculate 3D Euclidean distance
const getDistance = (p1: Landmark, p2: Landmark): number => {
  return Math.sqrt(
    Math.pow(p1.x - p2.x, 2) +
    Math.pow(p1.y - p2.y, 2) +
    Math.pow(p1.z - p2.z, 2)
  );
};

export const interpretHandGesture = (landmarks: Landmark[]): GestureResult => {
  if (!landmarks || landmarks.length < 21) {
    return { gesture: 'NONE', confidence: 0, description: 'No hand detected', emoji: '❓' };
  }

  // Define key joints
  const thumbTip = landmarks[4];
  const thumbIP = landmarks[3];
  const thumbMCP = landmarks[2];
  const indexTip = landmarks[8];
  const indexPIP = landmarks[6];
  const indexMCP = landmarks[5];
  const middleTip = landmarks[12];
  const middlePIP = landmarks[10];
  const middleMCP = landmarks[9];
  const ringTip = landmarks[16];
  const ringPIP = landmarks[14];
  const ringMCP = landmarks[13];
  const pinkyTip = landmarks[20];
  const pinkyPIP = landmarks[18];
  const pinkyMCP = landmarks[17];

  // Calculate distances for curling check
  // For standard fingers, we check if the tip is further from the MCP than the PIP is.
  const indexExtended = getDistance(indexTip, indexMCP) > getDistance(indexPIP, indexMCP) * 1.15;
  const middleExtended = getDistance(middleTip, middleMCP) > getDistance(middlePIP, middleMCP) * 1.15;
  const ringExtended = getDistance(ringTip, ringMCP) > getDistance(ringPIP, ringMCP) * 1.15;
  const pinkyExtended = getDistance(pinkyTip, pinkyMCP) > getDistance(pinkyPIP, pinkyMCP) * 1.15;

  // Thumb curl is trickier. Let's compare distance between thumb tip and index MCP.
  // If thumb is tucked in, thumbTip is close to indexMCP or thumbMCP.
  const thumbExtended = getDistance(thumbTip, indexMCP) > getDistance(thumbMCP, indexMCP) * 1.25 &&
                        getDistance(thumbTip, thumbMCP) > getDistance(thumbIP, thumbMCP) * 1.1;

  // Debugging or tracking counts of extended fingers
  const extendedCount =
    (indexExtended ? 1 : 0) +
    (middleExtended ? 1 : 0) +
    (ringExtended ? 1 : 0) +
    (pinkyExtended ? 1 : 0) +
    (thumbExtended ? 1 : 0);

  // 1. OK Sign (👌) -> SEND
  // Thumb tip and Index tip are touching, others (middle, ring, pinky) are extended.
  const thumbIndexDist = getDistance(thumbTip, indexTip);
  if (thumbIndexDist < 0.05 && middleExtended && ringExtended && pinkyExtended) {
    return {
      gesture: 'SEND',
      confidence: Math.max(0.7, 1 - thumbIndexDist / 0.05),
      description: 'OK Sign - Submit Prompt',
      emoji: '👌',
    };
  }

  // 2. Open Palm (🖐️) -> SPACE (or confirmation)
  // All fingers are extended.
  if (indexExtended && middleExtended && ringExtended && pinkyExtended && thumbExtended) {
    return {
      gesture: 'SPACE',
      confidence: 0.95,
      description: 'Open Palm - Add Space',
      emoji: '🖐️',
    };
  }

  // 3. Closed Fist (✊) -> CLEAR / DELETE
  // All fingers are curled (none extended).
  if (!indexExtended && !middleExtended && !ringExtended && !pinkyExtended && !thumbExtended) {
    return {
      gesture: 'CLEAR',
      confidence: 0.95,
      description: 'Fist - Clear Previous Word',
      emoji: '✊',
    };
  }

  // 4. Thumbs Up (👍) -> YES
  // Only thumb extended, and thumb tip is higher than wrist/MCP (pointing up).
  if (thumbExtended && !indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
    const isPointingUp = thumbTip.y < thumbMCP.y;
    if (isPointingUp) {
      return {
        gesture: 'YES',
        confidence: 0.9,
        description: 'Thumbs Up - "Yes"',
        emoji: '👍',
      };
    } else {
      // If thumb is extended but pointing down
      return {
        gesture: 'NO',
        confidence: 0.9,
        description: 'Thumbs Down - "No"',
        emoji: '👎',
      };
    }
  }

  // 5. Thumbs Down (👎) -> NO (alternate check if not caught by thumbs up y-orientation)
  if (thumbExtended && !indexExtended && !middleExtended && !ringExtended && !pinkyExtended && thumbTip.y > thumbMCP.y) {
    return {
      gesture: 'NO',
      confidence: 0.9,
      description: 'Thumbs Down - "No"',
      emoji: '👎',
    };
  }

  // 6. Victory Sign (✌️) -> HELLO
  // Index and middle extended, ring, pinky, thumb curled.
  if (indexExtended && middleExtended && !ringExtended && !pinkyExtended && !thumbExtended) {
    return {
      gesture: 'HELLO',
      confidence: 0.95,
      description: 'Victory Sign - "Hello"',
      emoji: '✌️',
    };
  }

  // 7. Pointing Up (☝️) -> I / ME
  // Only index finger extended.
  if (indexExtended && !middleExtended && !ringExtended && !pinkyExtended && !thumbExtended) {
    return {
      gesture: 'I',
      confidence: 0.9,
      description: 'Index Up - "I"',
      emoji: '☝️',
    };
  }

  // 8. Pinky Up (🤙 / custom "help" or ASL 'Y')
  // Pinky extended, index/middle/ring curled, thumb can be extended or curled.
  if (pinkyExtended && !indexExtended && !middleExtended && !ringExtended) {
    return {
      gesture: 'HELP',
      confidence: 0.85,
      description: 'Pinky Up - "Help"',
      emoji: '🤙',
    };
  }

  // 9. L-Sign (L-shape 🤟) -> LIKE
  // Thumb and Index extended, middle, ring, pinky curled.
  if (thumbExtended && indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
    return {
      gesture: 'LIKE',
      confidence: 0.9,
      description: 'L-Sign - "Like"',
      emoji: '🤟',
    };
  }

  // 10. W-Sign -> WHAT
  // Index, middle, ring extended, pinky curled, thumb curled.
  if (indexExtended && middleExtended && ringExtended && !pinkyExtended && !thumbExtended) {
    return {
      gesture: 'WHAT',
      confidence: 0.85,
      description: 'W-Sign - "What"',
      emoji: '👋', // Let's use a nice hand wave or similar as placeholder, or just letter representation
    };
  }

  // 11. Spiderman / I Love You (🤟) -> AWESOME
  // Thumb, Index, Pinky extended, middle and ring curled.
  if (thumbExtended && indexExtended && pinkyExtended && !middleExtended && !ringExtended) {
    return {
      gesture: 'AWESOME',
      confidence: 0.9,
      description: 'Spiderman Sign - "Awesome"',
      emoji: '🤟',
    };
  }

  return {
    gesture: 'NONE',
    confidence: 0.1,
    description: `Unknown configuration (${extendedCount} fingers)`,
    emoji: '🤔',
  };
};

export const GESTURE_DICTIONARY: { gesture: GestureType; word: string; emoji: string; desc: string }[] = [
  { gesture: 'HELLO', word: 'hello', emoji: '✌️', desc: 'Victory sign' },
  { gesture: 'YES', word: 'yes', emoji: '👍', desc: 'Thumbs up' },
  { gesture: 'NO', word: 'no', emoji: '👎', desc: 'Thumbs down' },
  { gesture: 'I', word: 'I', emoji: '☝️', desc: 'Point index up' },
  { gesture: 'LIKE', word: 'like', emoji: '🤟', desc: 'L-shape (Thumb & Index)' },
  { gesture: 'WHAT', word: 'what', emoji: '🖐️', desc: 'W-shape (Index, Middle, Ring up)' },
  { gesture: 'HELP', word: 'help', emoji: '🤙', desc: 'Pinky finger up' },
  { gesture: 'AWESOME', word: 'awesome', emoji: '🤟', desc: 'Spiderman (Thumb, Index, Pinky)' },
  { gesture: 'SPACE', word: '[Space]', emoji: '🖐️', desc: 'Open Palm (inserts a space)' },
  { gesture: 'CLEAR', word: '[Clear]', emoji: '✊', desc: 'Fist (clears last word, hold to clear all)' },
  { gesture: 'SEND', word: '[Send]', emoji: '👌', desc: 'OK sign (submits prompt)' },
];
