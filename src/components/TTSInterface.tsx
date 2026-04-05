import React, { useState, useRef, useEffect } from 'react';
import { 
  Play, 
  Download, 
  Settings, 
  FileText, 
  Layers, 
  Zap, 
  Trash2, 
  Plus, 
  CheckCircle2, 
  AlertCircle,
  Volume2,
  FileAudio,
  Clock,
  ChevronRight,
  Mic,
  Square,
  Loader2,
  Sparkles,
  Save,
  Bookmark,
  User,
  Globe,
  WifiOff,
  Search,
  Library,
  Languages
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useDropzone } from 'react-dropzone';
import JSZip from 'jszip';
import { generateTTS, splitTextIntoChunks, combineAudioChunks, parseSrt, srtTimeToSeconds, combineAudioWithTiming, analyzeVoice, cleanTextWithAI, adjustAudioDuration, detectLanguage, translateToVietnamese, translateSrt, AppError, ErrorType } from '../services/ttsService';
import { VoiceName, TTSChunk, TTSConfig, SubtitleItem, SavedClonedVoice } from '../types';
import { cn } from '../lib/utils';
import SRTAdjuster from './SRTAdjuster';

const VOICES: { name: VoiceName; label: string; gender: string; desc: string }[] = [
  { name: 'Kore', label: 'Kore (Nữ)', gender: 'Nữ', desc: 'Giọng nữ truyền cảm, phù hợp kể chuyện' },
  { name: 'Zephyr', label: 'Zephyr (Nữ)', gender: 'Nữ', desc: 'Giọng nữ nhẹ nhàng, trong trẻo' },
  { name: 'Puck', label: 'Puck (Nam)', gender: 'Nam', desc: 'Giọng nam trẻ trung, năng động' },
  { name: 'Charon', label: 'Charon (Nam)', gender: 'Nam', desc: 'Giọng nam trầm ấm, tin cậy' },
  { name: 'Fenrir', label: 'Fenrir (Nam)', gender: 'Nam', desc: 'Giọng nam mạnh mẽ, uy lực' },
];

const STYLES = [
  { id: 'Tự nhiên', label: 'Tự nhiên', desc: 'Giọng đọc chuẩn, rõ ràng' },
  { id: 'Kiêu ngạo', label: 'Kiêu ngạo (Giọng Kiêu)', desc: 'Phong cách tự tin, sắc sảo' },
  { id: 'Vui vẻ', label: 'Vui vẻ', desc: 'Năng động, hào hứng' },
  { id: 'Buồn bã', label: 'Buồn bã', desc: 'Trầm lắng, sâu sắc' },
  { id: 'Kể chuyện', label: 'Kể chuyện', desc: 'Truyền cảm, lôi cuốn' },
  { id: 'Nghiêm túc', label: 'Nghiêm túc', desc: 'Chuyên nghiệp, dứt khoát' },
];

const CAPCUT_VOICES = [
  { 
    id: 'cc-thanh-nu', 
    name: 'Thanh Nữ', 
    baseVoice: 'Kore' as VoiceName, 
    desc: 'Giọng nữ ngọt ngào, nhẹ nhàng, chuẩn CapCut',
    instruction: 'Sweet, gentle, professional young Vietnamese female voice. Clear articulation, moderate pace, melodic intonation.'
  },
  { 
    id: 'cc-hoat-hinh', 
    name: 'Cô Gái Hoạt Hình', 
    baseVoice: 'Zephyr' as VoiceName, 
    desc: 'Giọng nữ cao, nhí nhảnh, đáng yêu',
    instruction: 'High-pitched, energetic, cute, and expressive Vietnamese female voice. Fast pace, playful and excited tone.'
  },
  { 
    id: 'cc-ong-chu', 
    name: 'Ông Chú', 
    baseVoice: 'Charon' as VoiceName, 
    desc: 'Giọng nam trầm, trưởng thành, ấm áp',
    instruction: 'Deep, mature, warm, and authoritative Vietnamese male voice. Slow to moderate pace, fatherly and steady tone.'
  },
  { 
    id: 'cc-thanh-nien', 
    name: 'Anh Thanh Niên', 
    baseVoice: 'Puck' as VoiceName, 
    desc: 'Giọng nam trẻ trung, thân thiện, năng động',
    instruction: 'Friendly, casual, and energetic young Vietnamese male voice. Natural conversational tone, upbeat and clear.'
  },
  { 
    id: 'cc-google', 
    name: 'Chị Google', 
    baseVoice: 'Kore' as VoiceName, 
    desc: 'Giọng đọc huyền thoại, rõ ràng, khách quan',
    instruction: 'Neutral, flat, very clear, and slightly robotic Vietnamese female voice. Consistent pace, minimal emotional intonation.'
  }
];

export default function TTSInterface() {
  const [text, setText] = useState('');
  const [srtItems, setSrtItems] = useState<SubtitleItem[]>([]);
  const [config, setConfig] = useState<TTSConfig>({
    mode: 'online',
    voice: 'Kore',
    speed: 1.0,
    pitch: 1.0,
    style: 'Tự nhiên',
  });
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [chunks, setChunks] = useState<TTSChunk[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [analysisError, setAnalysisError] = useState<React.ReactNode | null>(null);
  const [progress, setProgress] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [subtitleContent, setSubtitleContent] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isSrtDetected, setIsSrtDetected] = useState(false);
  const [savedVoices, setSavedVoices] = useState<SavedClonedVoice[]>([]);
  const [isVoicesLoaded, setIsVoicesLoaded] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [clonedVoiceName, setClonedVoiceName] = useState('');
  const [detectedLang, setDetectedLang] = useState<{ language: string; code: string }>({ language: 'Chưa xác định', code: 'unknown' });
  const [isDetectingLang, setIsDetectingLang] = useState(false);
  const [activeTab, setActiveTab] = useState<'library' | 'settings'>('settings');
  const [mainTab, setMainTab] = useState<'tts' | 'srt'>('tts');
  const [searchQuery, setSearchQuery] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const offlineTimeoutsRef = useRef<NodeJS.Timeout[]>([]);

  useEffect(() => {
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      setBrowserVoices(voices.filter(v => v.lang.includes('vi') || v.lang.includes('en')));
      
      // Set default browser voice if none selected
      if (voices.length > 0 && !config.browserVoiceURI) {
        const viVoice = voices.find(v => v.lang.includes('vi'));
        if (viVoice) {
          setConfig(prev => ({ ...prev, browserVoiceURI: viVoice.voiceURI }));
        } else {
          setConfig(prev => ({ ...prev, browserVoiceURI: voices[0].voiceURI }));
        }
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      window.speechSynthesis.onvoiceschanged = null;
      offlineTimeoutsRef.current.forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    // Cleanup audio URL on unmount
    return () => {
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    // Detect if text looks like SRT
    const srtPattern = /\d+\n\d{2}:\d{2}:\d{2},\d{3} --> \d{2}:\d{2}:\d{2},\d{3}/;
    setIsSrtDetected(srtPattern.test(text));
  }, [text]);

  useEffect(() => {
    const stored = localStorage.getItem('super_tts_saved_voices');
    if (stored) {
      try {
        setSavedVoices(JSON.parse(stored));
      } catch (e) {
        console.error("Failed to load saved voices", e);
      }
    }
    setIsVoicesLoaded(true);
  }, []);

  useEffect(() => {
    if (isVoicesLoaded) {
      localStorage.setItem('super_tts_saved_voices', JSON.stringify(savedVoices));
    }
  }, [savedVoices, isVoicesLoaded]);

  const saveCurrentVoice = () => {
    if (!config.clonedVoiceProfile) return;
    
    const name = clonedVoiceName.trim() || config.clonedVoiceProfile.sourceFileName || "Giọng mới";

    const id = typeof crypto.randomUUID === 'function' 
      ? crypto.randomUUID() 
      : Math.random().toString(36).substring(2, 15) + Date.now().toString(36);

    const newVoice: SavedClonedVoice = {
      id,
      name,
      profile: {
        ...config.clonedVoiceProfile,
        baseVoice: config.voice // Store the base voice used
      },
      createdAt: Date.now()
    };

    setSavedVoices(prev => [newVoice, ...prev]);
    setIsSaved(true);
    setActiveTab('library'); // Switch to library tab after saving
    setTimeout(() => setIsSaved(false), 3000);
  };

  const deleteSavedVoice = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Bạn có chắc chắn muốn xóa giọng này khỏi thư viện?")) return;
    setSavedVoices(prev => prev.filter(v => v.id !== id));
  };

  const renameSavedVoice = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const voice = savedVoices.find(v => v.id === id);
    if (!voice) return;
    const newName = prompt("Nhập tên mới cho giọng đọc này:", voice.name);
    if (newName && newName !== voice.name) {
      setSavedVoices(prev => prev.map(v => v.id === id ? { ...v, name: newName } : v));
    }
  };

  const loadSavedVoice = (voice: SavedClonedVoice) => {
    console.log("Loading saved voice:", voice.name, "Base voice:", voice.profile.baseVoice);
    setConfig(prev => {
      const newConfig = { 
        ...prev, 
        clonedVoiceProfile: {
          ...voice.profile,
          name: voice.name
        },
        voice: voice.profile.baseVoice || prev.voice
      };
      console.log("New config after load:", newConfig);
      return newConfig;
    });
    setClonedVoiceName(voice.name);
    setActiveTab('settings');
  };

  const selectCapCutVoice = (v: typeof CAPCUT_VOICES[0]) => {
    setConfig(prev => ({
      ...prev,
      voice: v.baseVoice,
      clonedVoiceProfile: {
        name: v.name,
        description: v.desc,
        ttsInstruction: v.instruction,
        sourceFileName: 'CapCut Preset'
      }
    }));
    setClonedVoiceName(v.name);
  };

  const previewVoice = async (e: React.MouseEvent, voiceName: VoiceName, preset?: typeof CAPCUT_VOICES[0]) => {
    e.stopPropagation();
    if (previewingVoiceId) return;

    const id = preset ? preset.id : voiceName;
    setPreviewingVoiceId(id);

    try {
      const sampleText = "Chào bạn, đây là giọng đọc thử nghiệm của tôi.";
      const previewConfig: TTSConfig = {
        ...config,
        voice: voiceName,
        clonedVoiceProfile: preset ? {
          name: preset.name,
          description: preset.desc,
          ttsInstruction: preset.instruction,
          sourceFileName: 'CapCut Preset'
        } : undefined
      };

      const audioBase64 = await generateTTS(
        sampleText, 
        previewConfig.voice, 
        previewConfig.style, 
        previewConfig.clonedVoiceProfile,
        detectedLang.code
      );
      const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
      await audio.play();
    } catch (error) {
      console.error("Preview error:", error);
    } finally {
      setPreviewingVoiceId(null);
    }
  };

  const parseManualSrt = () => {
    const parsed = parseSrt(text);
    if (parsed.length > 0) {
      setSrtItems(parsed);
      setText(parsed.map(i => i.text).join('\n\n'));
    }
  };

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (text.trim().length >= 10) {
        setIsDetectingLang(true);
        try {
          const result = await detectLanguage(text);
          setDetectedLang(result);
        } catch (error) {
          console.error("Language detection error:", error);
        } finally {
          setIsDetectingLang(false);
        }
      } else {
        setDetectedLang({ language: 'Chưa xác định', code: 'unknown' });
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [text]);

  const handleCleanText = async () => {
    if (!text.trim() || isCleaning) return;
    setIsCleaning(true);
    try {
      const cleaned = await cleanTextWithAI(text);
      setText(cleaned);
      // Show a small toast or notification if possible, but for now just update text
    } catch (err: any) {
      console.error("Cleaning failed:", err);
      setAnalysisError(getErrorMessage(err, "Không thể làm sạch văn bản bằng AI. Vui lòng thử lại."));
    } finally {
      setIsCleaning(false);
    }
  };

  const formatSrtTime = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };

  const downloadSrt = (content: string | null) => {
    if (!content) return;
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `super-tts-${Date.now()}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getErrorMessage = (error: any, defaultMsg: string) => {
    let userMessage = defaultMsg;
    let instruction = "";

    if (error instanceof AppError) {
      userMessage = error.message;
      if (error.type === ErrorType.RATE_LIMIT) {
        instruction = "Hệ thống đang bận. Vui lòng đợi 1-2 phút trước khi thử lại.";
      } else if (error.type === ErrorType.INVALID_INPUT) {
        instruction = "Kiểm tra lại dữ liệu đầu vào (văn bản quá dài hoặc file lỗi).";
      } else if (error.type === ErrorType.INTERNAL_AI_ERROR) {
        instruction = "Lỗi máy chủ AI. Thử lại sau hoặc đổi giọng đọc.";
      }
    } else if (error.message?.includes("INVALID_ARGUMENT") || error.message?.includes("Invalid video data")) {
      userMessage = "Dữ liệu không hợp lệ hoặc bị lỗi.";
      instruction = "Hãy thử lại với file khác hoặc ghi âm lại.";
    }

    return (
      <div className="flex flex-col gap-1">
        <span className="font-bold">{userMessage}</span>
        {instruction && <span className="text-xs opacity-80 italic">{instruction}</span>}
      </div>
    );
  };

  const handleTranslate = async (mode: 'none' | 'audio' | 'srt' = 'none') => {
    if (!text.trim() || isTranslating) return;
    setIsTranslating(true);
    try {
      let currentSrt = [...srtItems];
      let currentText = text;

      if (currentSrt.length > 0) {
        const translatedSrt = await translateSrt(currentSrt);
        setSrtItems(translatedSrt);
        currentText = translatedSrt.map(i => i.text).join('\n\n');
        setText(currentText);
        currentSrt = translatedSrt;
        
        // Update subtitle content preview with EXACT original timing and standard format
        const srtText = translatedSrt.map((item, i) => `${i+1}\n${item.startTime} --> ${item.endTime}\n${item.text}`).join('\n\n');
        setSubtitleContent(srtText);
      } else {
        const translated = await translateToVietnamese(text);
        setText(translated);
        currentText = translated;
        
        // If no SRT items, generate dummy timings for the translated text
        const lines = translated.split(/\n+/).filter(l => l.trim());
        let currentTime = 0;
        const dummySrtItems = lines.map((line, index) => {
          const duration = Math.max(2, line.length / 15);
          const start = formatSrtTime(currentTime);
          currentTime += duration;
          const end = formatSrtTime(currentTime);
          currentTime += 0.5;
          return { index: index + 1, startTime: start, endTime: end, text: line.trim() };
        });
        setSrtItems(dummySrtItems);
        const srtText = dummySrtItems.map((item, i) => `${i+1}\n${item.startTime} --> ${item.endTime}\n${item.text}`).join('\n\n');
        setSubtitleContent(srtText);
        currentSrt = dummySrtItems;
      }

      if (mode === 'audio') {
        setTimeout(() => handleGenerate(), 500);
      } else if (mode === 'srt') {
        const srt = currentSrt.map((item, i) => `${i+1}\n${item.startTime} --> ${item.endTime}\n${item.text}`).join('\n\n');
        downloadSrt(srt);
      }
    } catch (err: any) {
      console.error("Translation failed:", err);
      setAnalysisError(getErrorMessage(err, "Không thể dịch văn bản. Vui lòng thử lại."));
    } finally {
      setIsTranslating(false);
    }
  };

  const handleOfflinePlay = () => {
    window.speechSynthesis.cancel();
    offlineTimeoutsRef.current.forEach(clearTimeout);
    offlineTimeoutsRef.current = [];

    let textChunks: string[] = [];
    let timingItems: { text: string; startTime: number }[] = [];

    if (srtItems.length > 0) {
      textChunks = srtItems.map(i => i.text);
      timingItems = srtItems.map(i => ({ text: i.text, startTime: srtTimeToSeconds(i.startTime) }));
    } else {
      textChunks = splitTextIntoChunks(text);
      // For plain text, we estimate timing to show progress
      let currentOffset = 0;
      timingItems = textChunks.map(t => {
        const item = { text: t, startTime: currentOffset };
        // Estimate duration: ~150 words per minute = 2.5 words per second
        // Average word length ~5 chars + space = 6 chars
        // So ~15 chars per second
        currentOffset += Math.max(2, t.length / 15); 
        return item;
      });
    }

    const selectedVoice = browserVoices.find(v => v.voiceURI === config.browserVoiceURI);

    setChunks(textChunks.map((t, i) => ({
      id: i.toString(),
      text: t,
      status: 'pending'
    })));

    // Schedule playback
    timingItems.forEach((item, i) => {
      const timeout = setTimeout(() => {
        // For SRT mode, we strictly follow timestamps and cancel previous speech to avoid overlap
        if (srtItems.length > 0) {
          window.speechSynthesis.cancel();
        }

        const utterance = new SpeechSynthesisUtterance(item.text);
        if (selectedVoice) utterance.voice = selectedVoice;
        
        // Adjust rate to match SRT duration if available
        if (srtItems.length > 0) {
          const srtItem = srtItems[i];
          const targetDuration = srtTimeToSeconds(srtItem.endTime) - srtTimeToSeconds(srtItem.startTime);
          // Estimate natural duration at rate 1.0 (~15 chars/sec)
          const estimatedDuration = item.text.length / 15;
          const calculatedRate = (estimatedDuration / targetDuration) * config.speed;
          utterance.rate = Math.max(0.5, Math.min(2.5, calculatedRate));
        } else {
          utterance.rate = config.speed;
        }
        
        utterance.pitch = config.pitch;
        
        utterance.onstart = () => {
          setChunks(prev => prev.map((c, idx) => idx === i ? { ...c, status: 'processing' } : c));
        };
        utterance.onend = () => {
          setChunks(prev => prev.map((c, idx) => idx === i ? { ...c, status: 'completed' } : c));
          if (i === timingItems.length - 1) setIsProcessing(false);
        };
        utterance.onerror = (event) => {
          console.error("SpeechSynthesis error:", event);
          setChunks(prev => prev.map((c, idx) => idx === i ? { ...c, status: 'error' } : c));
          if (i === timingItems.length - 1) setIsProcessing(false);
        };

        window.speechSynthesis.speak(utterance);
      }, item.startTime * 1000);
      offlineTimeoutsRef.current.push(timeout);
    });
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64 = (reader.result as string).split(',')[1];
          setIsAnalyzing(true);
          setAnalysisError(null);
          try {
            const { suggestedBaseVoice, ...profileData } = await analyzeVoice(base64, 'audio/webm');
            const name = 'Ghi âm ' + new Date().toLocaleTimeString();
            setConfig(prev => {
              const sVoice = suggestedBaseVoice as VoiceName;
              const validVoices: VoiceName[] = ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'];
              const finalBaseVoice = validVoices.includes(sVoice) ? sVoice : prev.voice;
              
              return { 
                ...prev, 
                voice: finalBaseVoice,
                clonedVoiceProfile: { 
                  ...profileData, 
                  baseVoice: finalBaseVoice,
                  sourceFileName: 'Ghi âm trực tiếp',
                  name: name
                } 
              };
            });
            setClonedVoiceName(name);
    } catch (err: any) {
      console.error("Voice analysis failed:", err);
      setAnalysisError(getErrorMessage(err, "Không thể phân tích giọng nói từ bản ghi âm."));
    } finally {
      setIsAnalyzing(false);
    }
        };
        reader.readAsDataURL(audioBlob);
        
        // Stop all tracks
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);

      timerRef.current = setInterval(() => {
        setRecordingTime(prev => {
          if (prev >= 10) {
            stopRecording();
            return 10;
          }
          return prev + 1;
        });
      }, 1000);

    } catch (err) {
      console.error("Error accessing microphone:", err);
      alert("Không thể truy cập micro. Vui lòng kiểm tra quyền truy cập.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (timerRef.current) clearInterval(timerRef.current);
    }
  };

  const onDrop = (acceptedFiles: File[]) => {
    setAnalysisError(null);
    acceptedFiles.forEach(file => {
      if ((file.type.startsWith('audio/') || file.type.startsWith('video/')) && file.size > 50 * 1024 * 1024) {
        setAnalysisError(`File "${file.name}" quá lớn (${(file.size / 1024 / 1024).toFixed(1)}MB). Giới hạn tối đa là 50MB để đảm bảo tốc độ xử lý.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = async () => {
        const content = reader.result as string;
        if (file.name.endsWith('.srt')) {
          const parsed = parseSrt(content);
          setSrtItems(parsed);
          setText(parsed.map(i => i.text).join('\n\n'));
        } else if (file.type.startsWith('audio/') || file.type.startsWith('video/')) {
          // Voice Cloning logic (Audio or Video)
          setIsAnalyzing(true);
          try {
            const base64 = (content as string).split(',')[1];
            const { suggestedBaseVoice, ...profileData } = await analyzeVoice(base64, file.type);
            const name = file.name.split('.')[0];
            setConfig(prev => {
              const sVoice = suggestedBaseVoice as VoiceName;
              const validVoices: VoiceName[] = ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'];
              const finalBaseVoice = validVoices.includes(sVoice) ? sVoice : prev.voice;

              return { 
                ...prev, 
                voice: finalBaseVoice,
                clonedVoiceProfile: { 
                  ...profileData, 
                  baseVoice: finalBaseVoice,
                  sourceFileName: file.name,
                  name: name
                } 
              };
            });
            setClonedVoiceName(name);
          } catch (err: any) {
            console.error("Voice analysis failed:", err);
            setAnalysisError(getErrorMessage(err, "Không thể phân tích giọng nói từ file này."));
          } finally {
            setIsAnalyzing(false);
          }
        } else {
          setText(prev => prev + (prev ? '\n\n' : '') + content);
        }
      };
      
      if (file.type.startsWith('audio/') || file.type.startsWith('video/')) {
        reader.readAsDataURL(file);
      } else {
        reader.readAsText(file);
      }
    });
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ 
    onDrop,
    accept: { 
      'text/plain': ['.txt'], 
      'application/x-subrip': ['.srt'],
      'audio/*': ['.mp3', '.wav', '.m4a', '.ogg'],
      'video/*': ['.mp4', '.mov', '.avi', '.webm']
    }
  });

  const handleGenerate = async () => {
    if (isProcessing) {
      if (config.mode === 'offline') {
        window.speechSynthesis.cancel();
        offlineTimeoutsRef.current.forEach(clearTimeout);
        offlineTimeoutsRef.current = [];
      }
      setIsProcessing(false);
      return;
    }

    if (!text.trim()) return;

    setIsProcessing(true);
    setProgress(0);
    
    // Cleanup previous audio URL
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
    setSubtitleContent(null);

    if (config.mode === 'offline') {
      handleOfflinePlay();
      return;
    }

    let textChunks: string[] = [];
    let timingItems: { text: string; startTime: number }[] = [];

    if (srtItems.length > 0) {
      textChunks = srtItems.map(i => i.text);
      timingItems = srtItems.map(i => ({ text: i.text, startTime: srtTimeToSeconds(i.startTime) }));
    } else {
      textChunks = splitTextIntoChunks(text);
    }

    const initialChunks: TTSChunk[] = textChunks.map((t, i) => ({
      id: `chunk-${i}`,
      text: t,
      status: 'pending',
    }));
    setChunks(initialChunks);

    const results: { text: string; audioBase64: string; startTime: number }[] = [];
    const completedBase64: string[] = [];

    try {
      for (let i = 0; i < textChunks.length; i++) {
        setChunks(prev => prev.map((c, idx) => idx === i ? { ...c, status: 'processing' } : c));
        
        // Add a delay between chunks to avoid rate limits (especially for free tier)
        if (i > 0) {
          await new Promise(resolve => setTimeout(resolve, 4000));
        }

        try {
          let audioBase64 = await generateTTS(
            textChunks[i], 
            config.voice, 
            config.style, 
            config.clonedVoiceProfile,
            detectedLang.code
          );
          
          // Adjust duration to match SRT if needed
          if (srtItems.length > 0) {
            const targetDuration = srtTimeToSeconds(srtItems[i].endTime) - srtTimeToSeconds(srtItems[i].startTime);
            audioBase64 = await adjustAudioDuration(audioBase64, targetDuration);
          }

          completedBase64[i] = audioBase64;
          
          if (srtItems.length > 0) {
            results.push({ 
              text: textChunks[i], 
              audioBase64, 
              startTime: timingItems[i].startTime 
            });
          }

          setChunks(prev => prev.map((c, idx) => idx === i ? { ...c, status: 'completed', audioData: audioBase64 } : c));
        } catch (err: any) {
          console.error(`Error in chunk ${i}:`, err);
          completedBase64[i] = ""; // Keep alignment
          
          let errorMessage = String(err.message || err);
          if (errorMessage.includes("429") || errorMessage.includes("RESOURCE_EXHAUSTED")) {
            errorMessage = "Hết hạn mức API (Rate Limit). Vui lòng đợi hoặc thử lại sau.";
          }
          
          setChunks(prev => prev.map((c, idx) => idx === i ? { ...c, status: 'error', error: errorMessage } : c));
        }

        setProgress(Math.round(((i + 1) / textChunks.length) * 100));
      }

      if (completedBase64.length > 0) {
        let finalBlob: Blob;
        if (srtItems.length > 0) {
          finalBlob = combineAudioWithTiming(results);
          setSubtitleContent(srtItems.map((item, i) => `${i+1}\n${item.startTime} --> ${item.endTime}\n${item.text}\n`).join('\n'));
        } else {
          finalBlob = combineAudioChunks(completedBase64);
          generateSubtitles(textChunks, completedBase64);
        }
        
        const url = URL.createObjectURL(finalBlob);
        setAudioUrl(url);
        audioUrlRef.current = url;
      }
    } catch (error: any) {
      console.error("Generation failed:", error);
      let userMessage = "Không thể tạo âm thanh. Vui lòng thử lại.";
      let instruction = "";

      if (error instanceof AppError) {
        userMessage = error.message;
        if (error.type === ErrorType.RATE_LIMIT) {
          instruction = "Hệ thống đang bận xử lý nhiều yêu cầu. Vui lòng đợi khoảng 1-2 phút trước khi thử lại.";
        } else if (error.type === ErrorType.INVALID_INPUT) {
          instruction = "Vui lòng kiểm tra lại văn bản nhập vào, đảm bảo không có ký tự lạ hoặc quá dài.";
        } else if (error.type === ErrorType.INTERNAL_AI_ERROR) {
          instruction = "Lỗi từ phía máy chủ AI. Bạn có thể thử đổi giọng đọc hoặc thử lại sau.";
        }
      }

      setAnalysisError(
        <div className="flex flex-col gap-1">
          <span className="font-bold">{userMessage}</span>
          {instruction && <span className="text-xs opacity-80 italic">{instruction}</span>}
        </div>
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const retryChunk = async (index: number) => {
    if (isProcessing) return;
    
    const chunk = chunks[index];
    if (!chunk) return;

    setChunks(prev => prev.map((c, idx) => idx === index ? { ...c, status: 'processing', error: undefined } : c));
    
    try {
      let audioBase64 = await generateTTS(chunk.text, config.voice, config.style, config.clonedVoiceProfile);
      
      // Adjust duration to match SRT if needed
      if (srtItems.length > 0) {
        const targetDuration = srtTimeToSeconds(srtItems[index].endTime) - srtTimeToSeconds(srtItems[index].startTime);
        audioBase64 = await adjustAudioDuration(audioBase64, targetDuration);
      }

      setChunks(prev => prev.map((c, idx) => idx === index ? { ...c, status: 'completed', audioData: audioBase64 } : c));
      
      // Update audio URL if all chunks are now completed
      const updatedChunks = [...chunks];
      updatedChunks[index] = { ...chunk, status: 'completed', audioData: audioBase64 };
      
      if (updatedChunks.every(c => c.status === 'completed')) {
        const completedBase64 = updatedChunks.map(c => c.audioData || "");
        let finalBlob: Blob;
        
        if (srtItems.length > 0) {
          const results = updatedChunks.map((c, i) => ({
            text: c.text,
            audioBase64: c.audioData || "",
            startTime: srtTimeToSeconds(srtItems[i].startTime)
          }));
          finalBlob = combineAudioWithTiming(results);
        } else {
          finalBlob = combineAudioChunks(completedBase64);
        }
        
        const url = URL.createObjectURL(finalBlob);
        setAudioUrl(url);
        audioUrlRef.current = url;
      }
    } catch (err: any) {
      console.error(`Manual retry failed for chunk ${index}:`, err);
      let errorMessage = String(err.message || err);
      let instruction = "";

      if (err instanceof AppError) {
        errorMessage = err.message;
        if (err.type === ErrorType.RATE_LIMIT) {
          instruction = "Đợi 1 phút rồi thử lại.";
        }
      }

      setChunks(prev => prev.map((c, idx) => idx === index ? { 
        ...c, 
        status: 'error', 
        error: instruction ? `${errorMessage} (${instruction})` : errorMessage 
      } : c));
    }
  };

  const generateSubtitles = (textChunks: string[], audioChunks: string[]) => {
    let srt = "";
    let currentTime = 0;

    textChunks.forEach((chunk, i) => {
      if (!audioChunks[i]) return; // Skip if audio failed for this chunk

      const binary = atob(audioChunks[i]);
      const duration = binary.length / (24000 * 2);
      
      const startTime = formatSrtTime(currentTime);
      const endTime = formatSrtTime(currentTime + duration);
      
      srt += `${i + 1}\n${startTime} --> ${endTime}\n${chunk}\n\n`;
      currentTime += duration;
    });

    setSubtitleContent(srt);
  };

  const downloadAll = async () => {
    if (!audioUrl) return;
    
    const a = document.createElement('a');
    a.href = audioUrl;
    a.download = `super-tts-${Date.now()}.wav`;
    a.click();

    if (subtitleContent) {
      const blob = new Blob([subtitleContent], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const s = document.createElement('a');
      s.href = url;
      s.download = `super-tts-${Date.now()}.srt`;
      s.click();
    }
  };

  const isCurrentVoiceSaved = savedVoices.some(v => v.profile.ttsInstruction === config.clonedVoiceProfile?.ttsInstruction);

  const filteredSavedVoices = savedVoices.filter(v => 
    v.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    v.profile.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-bg text-text-primary p-4 md:p-8 font-mono">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Header & Main Tabs */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-accent/20 border border-accent rounded-xl flex items-center justify-center shadow-[0_0_15px_rgba(var(--accent-rgb),0.2)]">
              <Volume2 className="text-accent w-7 h-7" />
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tighter uppercase italic">Super TTS Pro</h1>
              <p className="text-[10px] text-text-secondary uppercase tracking-widest font-bold opacity-70">Advanced Audio Engine v2.5 • Nghiapipi Edition</p>
            </div>
          </div>

          <div className="flex bg-card border border-white/10 p-1 rounded-xl">
            <button
              onClick={() => setMainTab('tts')}
              className={cn(
                "flex items-center gap-2 px-6 py-2 rounded-lg text-xs font-bold uppercase tracking-widest transition-all",
                mainTab === 'tts' ? "bg-accent text-bg shadow-lg" : "text-text-secondary hover:text-white"
              )}
            >
              <Zap size={14} />
              TTS Engine
            </button>
            <button
              onClick={() => setMainTab('srt')}
              className={cn(
                "flex items-center gap-2 px-6 py-2 rounded-lg text-xs font-bold uppercase tracking-widest transition-all",
                mainTab === 'srt' ? "bg-accent text-bg shadow-lg" : "text-text-secondary hover:text-white"
              )}
            >
              <Clock size={14} />
              SRT Adjuster
            </button>
          </div>
        </div>

        {mainTab === 'srt' ? (
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
          >
            <SRTAdjuster />
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* Left Column: Input & Config */}
            <div className="lg:col-span-7 space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs uppercase font-bold text-text-secondary">
                  <FileText size={14} />
                  <span>Văn bản đầu vào</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] uppercase opacity-50">
                  <div className={cn(
                    "w-2 h-2 rounded-full animate-pulse",
                    isProcessing ? "bg-accent" : "bg-text-secondary"
                  )} />
                  <span>{isProcessing ? 'Processing' : 'Standby'}</span>
                </div>
              </div>

          <div className="bg-card border border-white/10 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-white/10 flex items-center justify-between bg-white/5">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 text-xs uppercase font-bold text-text-secondary">
                    <FileText size={14} />
                    <span>Văn bản đầu vào</span>
                  </div>
                  {detectedLang.code !== 'unknown' && (
                    <div className={cn(
                      "flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border",
                      detectedLang.code === 'vi' 
                        ? "bg-green-500/10 text-green-500 border-green-500/30" 
                        : "bg-blue-500/10 text-blue-500 border-blue-500/30"
                    )}>
                      <Globe size={10} />
                      {detectedLang.language}
                    </div>
                  )}
                  {isDetectingLang && (
                    <div className="flex items-center gap-1.5 text-[9px] text-text-secondary animate-pulse">
                      <Loader2 size={10} className="animate-spin" />
                      Đang nhận diện...
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCleanText}
                    disabled={!text.trim() || isCleaning}
                    className={cn(
                      "flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all",
                      isCleaning 
                        ? "bg-purple-500/20 text-purple-500 border border-purple-500 animate-pulse" 
                        : "bg-purple-500/10 text-purple-500 border border-purple-500/30 hover:bg-purple-500/20"
                    )}
                    title="Sử dụng AI để làm sạch, chuẩn hóa và sửa lỗi văn bản"
                  >
                    {isCleaning ? <Loader2 size={10} className="animate-spin" /> : <Sparkles size={10} />}
                    Clean AI
                  </button>

                  <button
                    onClick={() => handleTranslate('none')}
                    disabled={isTranslating}
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 rounded-full text-[11px] font-bold uppercase tracking-widest transition-all",
                      isTranslating 
                        ? "bg-blue-500/20 text-blue-500 border border-blue-500 animate-pulse" 
                        : "bg-blue-500/10 text-blue-500 border border-blue-500/30 hover:bg-blue-500/20"
                    )}
                    title="Dịch văn bản hoặc file SRT sang tiếng Việt"
                  >
                    {isTranslating ? <Loader2 size={12} className="animate-spin" /> : <Languages size={12} />}
                    Dịch SRT/Văn bản
                  </button>

                  <button
                    onClick={() => downloadSrt(subtitleContent)}
                    disabled={!subtitleContent}
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 rounded-full text-[11px] font-bold uppercase tracking-widest transition-all bg-green-500/10 text-green-500 border border-green-500/30 hover:bg-green-500/20",
                      !subtitleContent && "opacity-50 cursor-not-allowed"
                    )}
                    title="Tải xuống file SRT đã dịch"
                  >
                    <Download size={12} />
                    Xuất SRT
                  </button>

                  <button
                    onClick={() => handleTranslate('audio')}
                    disabled={isTranslating || isProcessing}
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 rounded-full text-[11px] font-bold uppercase tracking-widest transition-all bg-accent/20 text-accent border border-accent/30 hover:bg-accent/30",
                      (isTranslating || isProcessing) && "opacity-50 cursor-not-allowed"
                    )}
                    title="Dịch sang tiếng Việt và tự động tạo Audio"
                  >
                    <Zap size={12} />
                    Dịch & Tạo Audio
                  </button>

                  <button
                    onClick={isRecording ? stopRecording : startRecording}
                    className={cn(
                      "flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all",
                      isRecording 
                        ? "bg-red-500/20 text-red-500 border border-red-500 animate-pulse" 
                        : "bg-accent/10 text-accent border border-accent/30 hover:bg-accent/20"
                    )}
                  >
                    {isRecording ? (
                      <>
                        <Square size={10} fill="currentColor" />
                        Dừng ({10 - recordingTime}s)
                      </>
                    ) : (
                      <>
                        <Mic size={10} />
                        Ghi âm 10s
                      </>
                    )}
                  </button>
                  
                  <label className="flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all bg-accent/10 text-accent border border-accent/30 hover:bg-accent/20 cursor-pointer">
                    <FileAudio size={10} />
                    Tải Video/Audio Clone
                    <input 
                      type="file" 
                      className="hidden" 
                      accept="audio/*,video/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onDrop([file]);
                      }}
                    />
                  </label>
                </div>
                {isSrtDetected && (
                  <button
                    onClick={parseManualSrt}
                    className="flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all bg-yellow-500/20 text-yellow-500 border border-yellow-500/30 hover:bg-yellow-500/30"
                    title="Phát hiện định dạng SRT. Nhấn để trích xuất văn bản và giữ lại mốc thời gian."
                  >
                    <Sparkles size={10} />
                    Parse SRT
                  </button>
                )}
                {srtItems.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        const srt = srtItems.map((item, i) => `${i+1}\n${item.startTime} --> ${item.endTime}\n${item.text}\n`).join('\n');
                        const blob = new Blob([srt], { type: 'text/plain' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `translated-${Date.now()}.srt`;
                        a.click();
                      }}
                      className="flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all bg-green-500/20 text-green-500 border border-green-500/30 hover:bg-green-500/30"
                      title="Tải xuống file SRT đã dịch"
                    >
                      <Download size={10} />
                      Tải SRT
                    </button>
                    
                    <button
                      onClick={async () => {
                        setIsTranslating(true);
                        try {
                          const translatedSrt = await translateSrt(srtItems);
                          setSrtItems(translatedSrt);
                          setText(translatedSrt.map(i => i.text).join('\n\n'));
                          
                          // After translation, trigger download
                          const srt = translatedSrt.map((item, i) => `${i+1}\n${item.startTime} --> ${item.endTime}\n${item.text}\n`).join('\n');
                          const blob = new Blob([srt], { type: 'text/plain' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `translated-srt-${Date.now()}.srt`;
                          a.click();
                        } catch (err) {
                          alert("Lỗi khi dịch và xuất SRT");
                        } finally {
                          setIsTranslating(false);
                        }
                      }}
                      className="flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all bg-blue-600/20 text-blue-400 border border-blue-600/30 hover:bg-blue-600/30"
                      title="Dịch sang tiếng Việt và tải xuống file SRT ngay"
                    >
                      <Languages size={10} />
                      Dịch & Xuất SRT
                    </button>
                  </div>
                )}
                <button 
                  onClick={() => {
                    setText('');
                    setSrtItems([]);
                  }}
                  className="text-text-secondary hover:text-red-500 transition-colors"
                  title="Xóa tất cả"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Nhập hoặc dán văn bản của bạn vào đây... Hệ thống hỗ trợ hàng triệu ký tự bằng cách tự động chia nhỏ."
              className="w-full h-[400px] bg-transparent p-6 outline-none resize-none text-sm leading-relaxed placeholder:opacity-30"
            />
            <div 
              {...getRootProps()} 
              className={cn(
                "p-4 border-t border-dashed border-white/10 text-center cursor-pointer transition-all",
                isDragActive ? "bg-accent/10 border-accent" : "hover:bg-white/5"
              )}
            >
              <input {...getInputProps()} />
              <p className="text-[10px] uppercase tracking-widest text-text-secondary">
                {isDragActive ? "Thả file vào đây..." : "Kéo thả file .txt, .srt hoặc file Video/Audio (tối đa 50MB) để Clone giọng"}
              </p>
            </div>
          </div>

          <AnimatePresence>
            {isAnalyzing && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="bg-accent/10 border border-accent/30 rounded-xl p-4 flex items-center gap-4"
              >
                <Zap className="text-accent animate-spin" size={20} />
                <div>
                  <p className="text-xs font-bold text-accent uppercase tracking-widest">Đang phân tích giọng nói...</p>
                  <p className="text-[10px] text-text-secondary">Hệ thống đang trích xuất đặc trưng âm thanh để Clone.</p>
                </div>
              </motion.div>
            )}

            {analysisError && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 flex items-center gap-4"
              >
                <AlertCircle className="text-red-500 shrink-0" size={20} />
                <div className="flex-1">
                  <p className="text-xs font-bold text-red-500 uppercase tracking-widest">Thông báo lỗi</p>
                  <div className="text-[10px] text-text-secondary leading-relaxed">{analysisError}</div>
                </div>
                <button 
                  onClick={() => setAnalysisError(null)}
                  className="text-text-secondary hover:text-white transition-colors"
                >
                  <Trash2 size={14} />
                </button>
              </motion.div>
            )}

            {config.clonedVoiceProfile && !isAnalyzing && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="bg-accent/20 border border-accent rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-accent uppercase tracking-widest">
                    <CheckCircle2 size={16} />
                    <span>Đã Clone: {config.clonedVoiceProfile.name || "Giọng Nói"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={isCurrentVoiceSaved ? () => setActiveTab('library') : saveCurrentVoice}
                      className={cn(
                        "flex items-center gap-1.5 px-2 py-1 rounded-lg transition-all text-[10px] font-bold uppercase",
                        isCurrentVoiceSaved 
                          ? "bg-accent/20 text-accent border border-accent/30 hover:bg-accent/30" 
                          : "bg-accent text-bg hover:scale-105"
                      )}
                      title={isCurrentVoiceSaved ? "Xem trong thư viện" : "Lưu giọng này vào thư viện để dùng lại sau"}
                    >
                      {isCurrentVoiceSaved ? (
                        <>
                          <Library size={12} />
                          Thư viện
                        </>
                      ) : (
                        <>
                          <Save size={12} />
                          Lưu Giọng
                        </>
                      )}
                    </button>
                    <button 
                      onClick={() => setConfig(prev => ({ ...prev, clonedVoiceProfile: undefined }))}
                      className="p-1.5 rounded-lg bg-red-500/10 text-red-500 hover:bg-red-500/20 transition-all"
                      title="Xóa giọng hiện tại"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <div className="p-3 bg-bg/50 rounded border border-accent/20">
                  <div className="flex flex-col gap-2 mb-2 pb-2 border-b border-white/5">
                    <div className="flex items-center gap-2">
                      <FileAudio size={12} className="text-accent" />
                      <span className="text-[10px] text-text-secondary truncate max-w-[200px]">
                        Nguồn: {config.clonedVoiceProfile.sourceFileName}
                      </span>
                    </div>
                    {!isCurrentVoiceSaved && (
                      <div className="flex items-center gap-2 mt-1">
                        <User size={12} className="text-accent" />
                        <input 
                          type="text"
                          value={clonedVoiceName}
                          onChange={(e) => setClonedVoiceName(e.target.value)}
                          placeholder="Đặt tên cho giọng này..."
                          className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] outline-none focus:border-accent/50 transition-all"
                        />
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-text-secondary uppercase mb-1">Đặc điểm nhận diện:</p>
                  <p className="text-[11px] leading-relaxed italic">"{config.clonedVoiceProfile.description}"</p>
                </div>
                <p className="text-[9px] text-accent/70 uppercase font-bold">Hệ thống sẽ bắt chước các đặc điểm này khi tạo Audio.</p>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-center gap-4">
            <button
              onClick={handleGenerate}
              disabled={!text.trim()}
              className={cn(
                "flex-1 py-4 rounded-xl font-bold uppercase tracking-widest flex items-center justify-center gap-3 transition-all",
                !text.trim() 
                  ? "bg-white/5 text-text-secondary cursor-not-allowed" 
                  : isProcessing
                    ? "bg-red-500/20 text-red-500 border border-red-500 hover:bg-red-500/30"
                    : "bg-accent text-bg hover:scale-[1.02] active:scale-95 shadow-[0_0_20px_rgba(0,255,0,0.3)]"
              )}
            >
              {isProcessing ? (
                <>
                  <Square size={20} fill="currentColor" />
                  Dừng {config.mode === 'online' ? 'Tạo' : 'Phát'}
                </>
              ) : (
                <>
                  <Play fill="currentColor" size={20} />
                  {config.mode === 'online' ? 'Bắt đầu tạo Audio' : 'Phát (Offline)'}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Column: Status & Output */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-card border border-white/10 rounded-xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex gap-4">
                <button
                  onClick={() => setActiveTab('settings')}
                  className={cn(
                    "flex items-center gap-2 text-xs uppercase font-bold transition-all pb-2 relative",
                    activeTab === 'settings' ? "text-accent" : "text-text-secondary hover:text-white"
                  )}
                >
                  <Settings size={14} />
                  <span>Cấu hình</span>
                  {activeTab === 'settings' && <motion.div layoutId="activeTab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-accent" />}
                </button>
                <button
                  onClick={() => setActiveTab('library')}
                  className={cn(
                    "flex items-center gap-2 text-xs uppercase font-bold transition-all pb-2 relative",
                    activeTab === 'library' ? "text-accent" : "text-text-secondary hover:text-white"
                  )}
                >
                  <Library size={14} />
                  <span>Thư viện ({savedVoices.length})</span>
                  {activeTab === 'library' && <motion.div layoutId="activeTab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-accent" />}
                </button>
              </div>
              <div className="flex bg-bg/50 p-1 rounded-lg border border-white/10">
                <button
                  onClick={() => setConfig(prev => ({ ...prev, mode: 'online' }))}
                  className={cn(
                    "flex items-center gap-2 px-3 py-1.5 rounded-md text-[10px] font-bold uppercase transition-all",
                    config.mode === 'online' ? "bg-accent text-bg" : "text-text-secondary hover:text-white"
                  )}
                >
                  <Globe size={12} />
                  Online
                </button>
                <button
                  onClick={() => setConfig(prev => ({ ...prev, mode: 'offline' }))}
                  className={cn(
                    "flex items-center gap-2 px-3 py-1.5 rounded-md text-[10px] font-bold uppercase transition-all",
                    config.mode === 'offline' ? "bg-accent text-bg" : "text-text-secondary hover:text-white"
                  )}
                >
                  <WifiOff size={12} />
                  Offline
                </button>
              </div>
            </div>
            
            <div className="space-y-6">
              {activeTab === 'library' ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="relative flex-1">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" size={14} />
                      <input 
                        type="text"
                        placeholder="Tìm kiếm giọng đã lưu..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full bg-bg/50 border border-white/10 rounded-lg py-2 pl-10 pr-4 text-xs outline-none focus:border-accent/50 transition-all"
                      />
                    </div>
                    <button
                      onClick={() => {
                        const dropzone = document.querySelector('input[type="file"]') as HTMLInputElement;
                        if (dropzone) dropzone.click();
                      }}
                      className="flex items-center gap-2 px-3 py-2 bg-accent text-bg rounded-lg text-[10px] font-bold uppercase hover:bg-accent/90 transition-all shrink-0"
                      title="Tải lên file audio mới để clone"
                    >
                      <Plus size={14} />
                      Thêm
                    </button>
                  </div>

                  {filteredSavedVoices.length > 0 ? (
                        <div className="grid grid-cols-1 gap-2 max-h-[500px] overflow-y-auto pr-1 custom-scrollbar">
                          {filteredSavedVoices.map(voice => (
                            <div
                              key={voice.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => {
                                console.log("Loading voice:", voice.name);
                                loadSavedVoice(voice);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  loadSavedVoice(voice);
                                }
                              }}
                              className={cn(
                                "group relative p-3 rounded-lg border text-left transition-all flex items-center justify-between cursor-pointer active:scale-[0.98] outline-none focus:ring-1 focus:ring-accent",
                                config.clonedVoiceProfile?.ttsInstruction === voice.profile.ttsInstruction
                                  ? "bg-accent/10 border-accent text-accent"
                                  : "bg-white/5 border-white/10 text-text-secondary hover:border-white/30 hover:bg-white/10"
                              )}
                            >
                          <div className="flex items-center gap-3 overflow-hidden">
                            <div className={cn(
                              "w-8 h-8 rounded-full flex items-center justify-center shrink-0",
                              config.clonedVoiceProfile?.ttsInstruction === voice.profile.ttsInstruction ? "bg-accent text-bg" : "bg-white/10"
                            )}>
                              <User size={14} />
                            </div>
                            <div className="overflow-hidden">
                              <div className="text-xs font-bold truncate">{voice.name}</div>
                              <div className="text-[9px] opacity-50 truncate italic">{voice.profile.description}</div>
                              <div className="text-[8px] opacity-30 mt-1">{new Date(voice.createdAt).toLocaleDateString()}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            {config.clonedVoiceProfile?.ttsInstruction === voice.profile.ttsInstruction && <CheckCircle2 size={14} />}
                            <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-all">
                              <button 
                                onClick={(e) => renameSavedVoice(voice.id, e)}
                                className="p-1 hover:text-accent transition-all"
                                title="Đổi tên"
                              >
                                <Save size={12} />
                              </button>
                              <button 
                                onClick={(e) => deleteSavedVoice(voice.id, e)}
                                className="p-1 hover:text-red-500 transition-all"
                                title="Xóa"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-12 border border-dashed border-white/10 rounded-xl">
                      <Bookmark size={32} className="mx-auto text-text-secondary opacity-20 mb-2" />
                      <p className="text-[10px] text-text-secondary uppercase tracking-widest">
                        {searchQuery ? "Không tìm thấy giọng phù hợp" : "Thư viện trống"}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {config.mode === 'online' ? (
                    <>
                      <div className="space-y-4">
                        <div className="flex items-center gap-2 text-[10px] uppercase font-bold text-text-secondary mb-2">
                          <Volume2 size={12} />
                          <span>{config.clonedVoiceProfile ? 'Chọn Giọng Nền (Base Voice)' : 'Chọn Giọng Đọc Mặc Định'}</span>
                        </div>
                        {config.clonedVoiceProfile && (
                          <div className="p-4 bg-accent/10 border border-accent/30 rounded-xl mb-6 shadow-sm">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <div className="w-2 h-2 rounded-full bg-accent animate-pulse" />
                                <p className="text-[11px] text-accent font-bold uppercase tracking-wider">Đang sử dụng Clone: {config.clonedVoiceProfile.name}</p>
                              </div>
                              <button 
                                onClick={() => setConfig(prev => ({ ...prev, clonedVoiceProfile: undefined }))}
                                className="text-[10px] text-accent hover:underline font-medium"
                              >
                                Gỡ bỏ Clone
                              </button>
                            </div>
                            <p className="text-[10px] text-text-secondary leading-relaxed italic">
                              "{config.clonedVoiceProfile.description}"
                            </p>
                            <div className="mt-3 pt-3 border-t border-accent/10">
                              <p className="text-[9px] text-text-secondary">
                                <span className="font-bold text-accent">Lưu ý:</span> Giọng nền ({VOICES.find(v => v.name === config.voice)?.label}) cung cấp âm sắc cơ bản. AI sẽ điều chỉnh giọng này để giống mẫu nhất.
                              </p>
                            </div>
                          </div>
                        )}

                        {detectedLang.code !== 'unknown' && detectedLang.code !== 'vi' && config.mode === 'online' && (
                          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg mb-4 flex items-start gap-3">
                            <AlertCircle size={16} className="text-amber-500 shrink-0 mt-0.5" />
                            <div>
                              <p className="text-[10px] font-bold text-amber-500 uppercase mb-1">Phát hiện ngôn ngữ: {detectedLang.language}</p>
                              <p className="text-[9px] text-text-secondary leading-normal">
                                Các giọng đọc hệ thống hiện tại được tối ưu cho Tiếng Việt. Bạn có thể thử sử dụng hoặc chuyển sang chế độ <span className="text-white font-bold">Offline</span> để chọn giọng đọc {detectedLang.language} từ trình duyệt.
                              </p>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-2">
                          <div className="text-[10px] uppercase font-bold text-text-secondary mt-2 mb-1 flex items-center gap-2">
                            <Sparkles size={10} className="text-accent" />
                            Giọng đọc CapCut Phổ biến
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
                            {CAPCUT_VOICES.map((v) => (
                              <div key={v.id} className="relative group/item">
                                <button
                                  onClick={() => selectCapCutVoice(v)}
                                  className={cn(
                                    "w-full p-2 rounded-lg border text-left transition-all flex items-center gap-3",
                                    config.clonedVoiceProfile?.name === v.name 
                                      ? "bg-accent/10 border-accent text-accent" 
                                      : "bg-white/5 border-white/10 text-text-secondary hover:border-white/30"
                                  )}
                                >
                                  <div className={cn(
                                    "w-6 h-6 rounded-full flex items-center justify-center shrink-0",
                                    config.clonedVoiceProfile?.name === v.name ? "bg-accent text-bg" : "bg-white/10"
                                  )}>
                                    <Zap size={10} />
                                  </div>
                                  <div className="overflow-hidden pr-6">
                                    <div className="text-[10px] font-bold truncate">{v.name}</div>
                                    <div className="text-[8px] opacity-50 truncate">{v.desc}</div>
                                  </div>
                                </button>
                                <button
                                  onClick={(e) => previewVoice(e, v.baseVoice, v)}
                                  disabled={previewingVoiceId !== null}
                                  className={cn(
                                    "absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-accent/20 text-accent hover:bg-accent hover:text-bg transition-all opacity-0 group-hover/item:opacity-100",
                                    previewingVoiceId === v.id && "opacity-100 bg-accent text-bg"
                                  )}
                                  title="Nghe thử"
                                >
                                  {previewingVoiceId === v.id ? <Loader2 size={10} className="animate-spin" /> : <Play size={10} fill="currentColor" />}
                                </button>
                              </div>
                            ))}
                          </div>

                          <div className="text-[10px] uppercase font-bold text-text-secondary mt-2 mb-1">Giọng đọc Hệ thống</div>
                          {VOICES.map((v) => (
                            <div key={v.name} className="relative group/item">
                              <button
                                onClick={() => setConfig(prev => {
                                  const newConfig = { ...prev, voice: v.name };
                                  // Nếu đang dùng preset CapCut thì gỡ bỏ để quay về giọng hệ thống thuần túy
                                  if (prev.clonedVoiceProfile?.sourceFileName === 'CapCut Preset') {
                                    newConfig.clonedVoiceProfile = undefined;
                                  }
                                  return newConfig;
                                })}
                                className={cn(
                                  "w-full p-3 rounded-lg border text-left transition-all flex items-center justify-between",
                                  config.voice === v.name 
                                    ? (config.clonedVoiceProfile 
                                        ? "bg-accent/5 border-accent/40 text-accent/70" // Style mờ hơn khi chỉ là giọng nền
                                        : "bg-accent/10 border-accent text-accent") 
                                    : "bg-white/5 border-white/10 text-text-secondary hover:border-white/30"
                                )}
                              >
                                <div className="flex items-center gap-3">
                                  <div className={cn(
                                    "w-8 h-8 rounded-full flex items-center justify-center",
                                    config.voice === v.name ? "bg-accent text-bg" : "bg-white/10"
                                  )}>
                                    <Volume2 size={14} />
                                  </div>
                                  <div>
                                    <div className="text-xs font-bold">{v.label} {config.voice === v.name && config.clonedVoiceProfile && "(Nền)"}</div>
                                    <div className="text-[10px] opacity-50">{v.desc}</div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 pr-8">
                                  {config.voice === v.name && <CheckCircle2 size={16} />}
                                </div>
                              </button>
                              <button
                                onClick={(e) => previewVoice(e, v.name)}
                                disabled={previewingVoiceId !== null}
                                className={cn(
                                  "absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-accent/20 text-accent hover:bg-accent hover:text-bg transition-all opacity-0 group-hover/item:opacity-100",
                                  previewingVoiceId === v.name && "opacity-100 bg-accent text-bg"
                                )}
                                title="Nghe thử"
                              >
                                {previewingVoiceId === v.name ? <Loader2 size={10} className="animate-spin" /> : <Play size={10} fill="currentColor" />}
                              </button>
                            </div>
                          ))}
                        </div>

                        <div className="pt-4">
                          <div className="flex items-center gap-2 text-[10px] uppercase font-bold text-text-secondary mb-3">
                            <Zap size={12} />
                            <span>Phong cách / Thái độ (Giọng Kiêu, Vui,...)</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {STYLES.map((s) => (
                              <button
                                key={s.id}
                                onClick={() => setConfig(prev => ({ ...prev, style: s.id }))}
                                className={cn(
                                  "p-2 rounded border text-left transition-all",
                                  config.style === s.id 
                                    ? "bg-accent/20 border-accent text-accent" 
                                    : "bg-white/5 border-white/10 text-text-secondary hover:border-white/30"
                                )}
                              >
                                <div className="text-[10px] font-bold">{s.label}</div>
                                <div className="text-[8px] opacity-40 truncate">{s.desc}</div>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-4">
                      <div className="p-4 bg-accent/10 border border-accent/30 rounded-xl">
                        <p className="text-[10px] text-accent uppercase font-bold mb-2">Chế độ Offline (Browser TTS)</p>
                        <p className="text-[10px] text-text-secondary leading-relaxed">
                          Sử dụng giọng đọc có sẵn trong trình duyệt của bạn. Không tốn phí API, hoạt động offline nhưng chất lượng phụ thuộc vào máy tính của bạn.
                        </p>
                      </div>
                      
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-[10px] uppercase font-bold text-text-secondary mb-2">
                          <Volume2 size={12} />
                          <span>Chọn Giọng Đọc Trình Duyệt</span>
                        </div>
                        <div className="grid grid-cols-1 gap-2 max-h-[300px] overflow-y-auto pr-1 custom-scrollbar">
                          {browserVoices.length > 0 ? (
                            browserVoices.map((v) => (
                              <button
                                key={v.voiceURI}
                                onClick={() => setConfig(prev => ({ ...prev, browserVoiceURI: v.voiceURI }))}
                                className={cn(
                                  "p-3 rounded-lg border text-left transition-all flex items-center justify-between group",
                                  config.browserVoiceURI === v.voiceURI 
                                    ? "bg-accent/10 border-accent text-accent" 
                                    : "bg-white/5 border-white/10 text-text-secondary hover:border-white/30"
                                )}
                              >
                                <div className="flex items-center gap-3 overflow-hidden">
                                  <div className={cn(
                                    "w-8 h-8 rounded-full flex items-center justify-center shrink-0",
                                    config.browserVoiceURI === v.voiceURI ? "bg-accent text-bg" : "bg-white/10"
                                  )}>
                                    <Volume2 size={14} />
                                  </div>
                                  <div className="overflow-hidden">
                                    <div className="text-xs font-bold truncate">{v.name}</div>
                                    <div className="text-[9px] opacity-50 truncate">{v.lang}</div>
                                  </div>
                                </div>
                                {config.browserVoiceURI === v.voiceURI && <CheckCircle2 size={16} />}
                              </button>
                            ))
                          ) : (
                            <p className="text-[10px] text-center text-text-secondary py-4">Không tìm thấy giọng đọc nào trong trình duyệt.</p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4 pt-4">
                        <div className="space-y-2">
                          <label className="text-[10px] uppercase font-bold text-text-secondary">Tốc độ: {config.speed}x</label>
                          <input 
                            type="range" min="0.5" max="2" step="0.1" 
                            value={config.speed} 
                            onChange={(e) => setConfig(prev => ({ ...prev, speed: parseFloat(e.target.value) }))}
                            className="w-full accent-accent"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] uppercase font-bold text-text-secondary">Tông: {config.pitch}</label>
                          <input 
                            type="range" min="0.5" max="2" step="0.1" 
                            value={config.pitch} 
                            onChange={(e) => setConfig(prev => ({ ...prev, pitch: parseFloat(e.target.value) }))}
                            className="w-full accent-accent"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="bg-card border border-white/10 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-white/10 bg-white/5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs uppercase font-bold text-text-secondary">
                <Layers size={14} />
                <span>Tiến trình xử lý</span>
              </div>
              <span className="text-[10px] text-accent font-bold">{chunks.length} Chunks</span>
            </div>
            <div className="max-h-[300px] overflow-y-auto p-4 space-y-2">
              {chunks.length === 0 ? (
                <div className="h-40 flex flex-col items-center justify-center text-text-secondary opacity-30 space-y-2">
                  <Clock size={32} />
                  <p className="text-[10px] uppercase tracking-widest">Chưa có dữ liệu</p>
                </div>
              ) : (
                chunks.map((chunk, i) => (
                  <div 
                    key={chunk.id}
                    className="flex items-center gap-3 p-2 rounded bg-white/5 border border-white/5 text-[10px]"
                  >
                    <div className="w-6 h-6 flex items-center justify-center opacity-50">
                      {i + 1}
                    </div>
                    <div className="flex-1 truncate opacity-70">
                      {chunk.text}
                    </div>
                    <div className="flex items-center gap-2">
                      {chunk.status === 'processing' && <Zap size={12} className="text-accent animate-pulse" />}
                      {chunk.status === 'completed' && <CheckCircle2 size={12} className="text-accent" />}
                      {chunk.status === 'error' && (
                        <button 
                          onClick={() => retryChunk(i)}
                          className="flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/20 text-red-500 hover:bg-red-500/30 transition-all border border-red-500/30"
                          title="Thử lại đoạn này"
                        >
                          <Zap size={10} />
                          <span>Thử lại</span>
                        </button>
                      )}
                      <span className={cn(
                        "uppercase font-bold",
                        chunk.status === 'completed' ? "text-accent" : 
                        chunk.status === 'error' ? "text-red-500" : "text-text-secondary"
                      )}>
                        {chunk.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {audioUrl && (
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-accent/10 border border-accent rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs uppercase font-bold text-accent">
                  <FileAudio size={16} />
                  <span>Kết quả hoàn tất</span>
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => downloadSrt(subtitleContent)}
                    className="bg-green-500/20 text-green-500 border border-green-500/30 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest hover:bg-green-500/30 transition-all flex items-center gap-2"
                  >
                    <FileText size={14} />
                    Tải SRT
                  </button>
                  <button 
                    onClick={downloadAll}
                    className="bg-accent text-bg px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest hover:scale-105 transition-transform flex items-center gap-2"
                  >
                    <Download size={14} />
                    Tải xuống (.wav + .srt)
                  </button>
                </div>
              </div>
              <audio controls src={audioUrl} className="w-full h-10 invert hue-rotate-180 brightness-200" />
              <div className="p-3 bg-bg/50 rounded border border-accent/20">
                <p className="text-[10px] text-text-secondary uppercase mb-2 flex items-center gap-1">
                  <Clock size={10} /> Ước tính phụ đề (SRT)
                </p>
                <div className="text-[10px] font-mono opacity-60 max-h-24 overflow-y-auto whitespace-pre-wrap">
                  {subtitleContent}
                </div>
              </div>
            </motion.div>
          )}

          <div className="bg-card border border-white/10 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs uppercase font-bold text-text-secondary">
              <Zap size={14} className="text-accent" />
              <span>Hướng dẫn sử dụng</span>
            </div>
            <ul className="text-[10px] space-y-2 text-text-secondary leading-relaxed list-disc pl-4">
              <li>Dán văn bản trực tiếp hoặc kéo thả file <span className="text-accent">.txt</span> để chuyển đổi.</li>
              <li>Tải lên file <span className="text-accent">.srt</span> để tạo audio khớp với timing có sẵn.</li>
              <li>Hệ thống tự động chia nhỏ văn bản dài hàng triệu ký tự để xử lý ổn định.</li>
              <li>Chọn giọng đọc phù hợp ở bảng bên phải trước khi bắt đầu.</li>
              <li>Sau khi hoàn tất, bạn có thể tải về file Audio (.wav) và Phụ đề (.srt) tương ứng.</li>
            </ul>
          </div>
        </div>
      )}

        <div className="mt-12 border-t border-white/5 pt-8 text-center space-y-4">
        <div className="flex items-center justify-center gap-8 opacity-30">
          <div className="flex items-center gap-2">
            <Zap size={14} />
            <span className="text-[10px] uppercase tracking-widest">Tốc độ siêu việt</span>
          </div>
          <div className="flex items-center gap-2">
            <Layers size={14} />
            <span className="text-[10px] uppercase tracking-widest">Không giới hạn</span>
          </div>
          <div className="flex items-center gap-2">
            <Plus size={14} />
            <span className="text-[10px] uppercase tracking-widest">Xử lý hàng loạt</span>
          </div>
        </div>
        <p className="text-[10px] text-text-secondary uppercase tracking-[0.2em]">
          Powered by Gemini 2.5 Flash TTS Engine
        </p>
      </div>
    </div>
  </div>
  );
}
