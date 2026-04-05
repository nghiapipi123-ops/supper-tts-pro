import React, { useState, useEffect } from 'react';
import { 
  Clock, 
  Download, 
  Trash2, 
  Plus, 
  Minus, 
  FastForward, 
  Rewind,
  FileText,
  AlertCircle,
  CheckCircle2,
  Save,
  RefreshCw,
  Zap
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useDropzone } from 'react-dropzone';
import { parseSrt, srtTimeToSeconds } from '../services/ttsService';
import { SubtitleItem } from '../types';
import { cn } from '../lib/utils';

export default function SRTAdjuster() {
  const [srtContent, setSrtContent] = useState('');
  const [items, setItems] = useState<SubtitleItem[]>([]);
  const [offset, setOffset] = useState(0); // in seconds
  const [speed, setSpeed] = useState(1.0);
  const [isSuccess, setIsSuccess] = useState(false);

  const onDrop = (acceptedFiles: File[]) => {
    acceptedFiles.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        const content = reader.result as string;
        setSrtContent(content);
        const parsed = parseSrt(content);
        setItems(parsed);
      };
      reader.readAsText(file);
    });
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ 
    onDrop,
    accept: { 'application/x-subrip': ['.srt'], 'text/plain': ['.txt'] }
  });

  const formatSrtTime = (seconds: number) => {
    if (seconds < 0) seconds = 0;
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };

  const adjustedItems = items.map(item => {
    const startSec = srtTimeToSeconds(item.startTime);
    const endSec = srtTimeToSeconds(item.endTime);
    
    // Apply speed first (scaling) then offset
    const newStart = (startSec / speed) + offset;
    const newEnd = (endSec / speed) + offset;

    return {
      ...item,
      startTime: formatSrtTime(newStart),
      endTime: formatSrtTime(newEnd)
    };
  });

  const generateSrtString = () => {
    return adjustedItems.map(item => 
      `${item.index}\n${item.startTime} --> ${item.endTime}\n${item.text}\n`
    ).join('\n');
  };

  const handleDownload = () => {
    const content = generateSrtString();
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `adjusted_${Date.now()}.srt`;
    a.click();
    setIsSuccess(true);
    setTimeout(() => setIsSuccess(false), 3000);
  };

  const handleManualInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setSrtContent(val);
    const parsed = parseSrt(val);
    setItems(parsed);
  };

  return (
    <div className="space-y-6">
      <div className="bg-card border border-white/10 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-white/5">
          <div className="flex items-center gap-2 text-xs uppercase font-bold text-text-secondary">
            <FileText size={14} />
            <span>Nội dung SRT</span>
          </div>
          <div className="flex items-center gap-4">
            <button 
              onClick={() => {
                setSrtContent('');
                setItems([]);
              }}
              className="text-text-secondary hover:text-red-500 transition-colors"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
        <textarea
          value={srtContent}
          onChange={handleManualInput}
          placeholder="Dán nội dung file SRT vào đây hoặc kéo thả file..."
          className="w-full h-[300px] bg-transparent p-6 outline-none resize-none text-sm font-mono leading-relaxed placeholder:opacity-30"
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
            {isDragActive ? "Thả file vào đây..." : "Kéo thả file .srt hoặc .txt vào đây"}
          </p>
        </div>
      </div>

      {items.length > 0 && (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-1 md:grid-cols-2 gap-6"
        >
          {/* Controls */}
          <div className="bg-card border border-white/10 rounded-xl p-6 space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-widest text-text-secondary flex items-center gap-2">
                  <Clock size={14} />
                  Độ trễ (Offset)
                </label>
                <span className={cn(
                  "text-xs font-bold px-2 py-0.5 rounded border",
                  offset > 0 ? "text-green-500 border-green-500/30 bg-green-500/10" : 
                  offset < 0 ? "text-red-500 border-red-500/30 bg-red-500/10" : 
                  "text-text-secondary border-white/10 bg-white/5"
                )}>
                  {offset > 0 ? '+' : ''}{offset.toFixed(3)}s
                </span>
              </div>
              <div className="flex items-center gap-4">
                <button 
                  onClick={() => setOffset(prev => prev - 1)}
                  className="p-2 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 transition-all"
                >
                  <Rewind size={16} />
                </button>
                <input 
                  type="range" 
                  min="-10" 
                  max="10" 
                  step="0.001"
                  value={offset}
                  onChange={(e) => setOffset(parseFloat(e.target.value))}
                  className="flex-1 accent-accent"
                />
                <button 
                  onClick={() => setOffset(prev => prev + 1)}
                  className="p-2 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 transition-all"
                >
                  <FastForward size={16} />
                </button>
              </div>
              <div className="flex justify-center">
                <button 
                  onClick={() => setOffset(0)}
                  className="text-[10px] uppercase font-bold text-text-secondary hover:text-accent transition-colors flex items-center gap-1"
                >
                  <RefreshCw size={10} />
                  Reset Offset
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-widest text-text-secondary flex items-center gap-2">
                  <Zap size={14} />
                  Tốc độ (Speed/Scale)
                </label>
                <span className="text-xs font-bold px-2 py-0.5 rounded border border-white/10 bg-white/5 text-accent">
                  {speed.toFixed(2)}x
                </span>
              </div>
              <div className="flex items-center gap-4">
                <button 
                  onClick={() => setSpeed(prev => Math.max(0.5, prev - 0.1))}
                  className="p-2 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 transition-all"
                >
                  <Minus size={16} />
                </button>
                <input 
                  type="range" 
                  min="0.5" 
                  max="2.0" 
                  step="0.01"
                  value={speed}
                  onChange={(e) => setSpeed(parseFloat(e.target.value))}
                  className="flex-1 accent-accent"
                />
                <button 
                  onClick={() => setSpeed(prev => Math.min(2.0, prev + 0.1))}
                  className="p-2 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 transition-all"
                >
                  <Plus size={16} />
                </button>
              </div>
              <div className="flex justify-center">
                <button 
                  onClick={() => setSpeed(1.0)}
                  className="text-[10px] uppercase font-bold text-text-secondary hover:text-accent transition-colors flex items-center gap-1"
                >
                  <RefreshCw size={10} />
                  Reset Speed
                </button>
              </div>
            </div>

            <button
              onClick={handleDownload}
              className="w-full py-4 bg-accent text-bg font-bold uppercase tracking-widest rounded-xl flex items-center justify-center gap-3 hover:opacity-90 transition-all shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]"
            >
              <Download size={20} />
              Tải xuống file đã chỉnh
            </button>

            {isSuccess && (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center justify-center gap-2 text-green-500 text-xs font-bold uppercase tracking-widest"
              >
                <CheckCircle2 size={14} />
                Đã lưu thành công!
              </motion.div>
            )}
          </div>

          {/* Preview */}
          <div className="bg-card border border-white/10 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-widest text-text-secondary">Xem trước (Preview)</h3>
              <span className="text-[10px] text-text-secondary">{items.length} dòng phụ đề</span>
            </div>
            <div className="h-[300px] overflow-y-auto space-y-3 pr-2 custom-scrollbar">
              {adjustedItems.slice(0, 50).map((item, idx) => (
                <div key={idx} className="p-3 bg-white/5 border border-white/5 rounded-lg text-[11px] space-y-1">
                  <div className="flex items-center justify-between opacity-50 font-bold">
                    <span>#{item.index}</span>
                    <span>{item.startTime} → {item.endTime}</span>
                  </div>
                  <p className="text-text-primary">{item.text}</p>
                </div>
              ))}
              {items.length > 50 && (
                <p className="text-center text-[10px] text-text-secondary italic">... và {items.length - 50} dòng khác</p>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {items.length === 0 && (
        <div className="bg-card border border-white/10 rounded-xl p-12 flex flex-col items-center justify-center text-center space-y-4">
          <div className="w-16 h-16 bg-white/5 border border-white/10 rounded-full flex items-center justify-center">
            <Clock className="text-text-secondary opacity-30" size={32} />
          </div>
          <div className="max-w-md">
            <h3 className="text-lg font-bold uppercase tracking-tighter italic">Chưa có dữ liệu</h3>
            <p className="text-xs text-text-secondary leading-relaxed">
              Tải lên file SRT hoặc dán nội dung phụ đề để bắt đầu điều chỉnh thời gian. 
              Bạn có thể tăng/giảm độ trễ hoặc thay đổi tốc độ phát của phụ đề.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
