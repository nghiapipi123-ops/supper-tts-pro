export interface TTSChunk {
  id: string;
  text: string;
  audioData?: string; // base64
  status: 'pending' | 'processing' | 'completed' | 'error';
  error?: string;
}

export interface SubtitleItem {
  index: number;
  startTime: string;
  endTime: string;
  text: string;
}

export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export interface SavedClonedVoice {
  id: string;
  name: string;
  profile: {
    description: string;
    ttsInstruction: string;
    sourceFileName?: string;
    baseVoice?: VoiceName;
  };
  createdAt: number;
}

export interface TTSConfig {
  mode: 'online' | 'offline';
  voice: VoiceName;
  browserVoiceURI?: string;
  speed: number;
  pitch: number;
  style: string;
  clonedVoiceProfile?: {
    name?: string;
    description: string;
    ttsInstruction: string;
    sourceFileName?: string;
    baseVoice?: VoiceName;
  };
}
