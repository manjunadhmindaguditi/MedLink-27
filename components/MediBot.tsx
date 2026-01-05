
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  MessageSquare, Send, Bot, Minimize2, Sparkles, 
  Loader2, Volume2, VolumeX, Waves, Mic, MicOff, Square 
} from 'lucide-react';
import { getGeminiResponse } from '../services/geminiUtility';

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'bot';
  timestamp: Date;
}

const MediBot = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      text: "Hi! I'm MediBot 🤖. I am here to help with your medicine donations and healthcare queries. How can I assist you today?",
      sender: 'bot',
      timestamp: new Date()
    }
  ]);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isTyping, isOpen]);

  // Handle Send Logic
  const handleSend = useCallback(async (textOverride?: string) => {
    const textToSend = textOverride || inputText.trim();
    if (!textToSend || isTyping) return;

    const userText = textToSend;
    const newUserMsg: Message = {
      id: Date.now().toString(),
      text: userText,
      sender: 'user',
      timestamp: new Date()
    };

    setMessages(prev => [...prev, newUserMsg]);
    setInputText('');
    setIsTyping(true);
    
    // Stop listening if user hits send
    if (isListening) {
      recognitionRef.current?.stop();
    }

    try {
      const botText = await getGeminiResponse(messages, userText);
      const botMsgId = (Date.now() + 1).toString();

      const botResponse: Message = {
        id: botMsgId,
        text: botText,
        sender: 'bot',
        timestamp: new Date()
      };
      
      setMessages(prev => [...prev, botResponse]);
      
      // We don't auto-play audio per requirements (only on-demand click)
      // but if the user didn't manually mute, we could toast them.
    } catch (error) {
      const botMsgId = (Date.now() + 1).toString();
      const errorText = "Kshaminchandi, I am facing a technical issue. Please try again later.";
      const errorMsg: Message = {
        id: botMsgId,
        text: errorText,
        sender: 'bot',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setIsTyping(false);
    }
  }, [inputText, isTyping, isListening, messages]);

  // Initialize Speech Recognition
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = false;
      recognitionRef.current.lang = 'en-IN'; // Optimized for Indian context (supports code-switching better)

      recognitionRef.current.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (transcript) {
          // AUTO-SEND LOGIC: Trigger send immediately after capture
          handleSend(transcript);
        }
        setIsListening(false);
      };

      recognitionRef.current.onerror = () => {
        setIsListening(false);
      };

      recognitionRef.current.onend = () => {
        setIsListening(false);
      };
    }
  }, [handleSend]);

  const handleVoiceInput = () => {
    if (!recognitionRef.current) {
      alert("Speech recognition is not supported in this browser.");
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
    } else {
      setIsListening(true);
      recognitionRef.current.start();
    }
  };

  const handleSpeak = (text: string, msgId: string) => {
    if (!('speechSynthesis' in window)) return;

    if (speakingMsgId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    
    const isTelugu = /[\u0C00-\u0C7F]/.test(text);
    let selectedVoice = null;
    
    if (isTelugu) {
      selectedVoice = voices.find(v => v.lang.startsWith('te-IN')) || 
                      voices.find(v => v.lang.startsWith('te'));
    } else {
      selectedVoice = voices.find(v => v.lang === 'en-IN') || 
                      voices.find(v => v.name.includes('Indian')) ||
                      voices.find(v => v.lang.startsWith('en'));
    }

    if (selectedVoice) utterance.voice = selectedVoice;
    utterance.rate = 0.95;
    utterance.pitch = 1.0;
    
    utterance.onstart = () => setSpeakingMsgId(msgId);
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);

    window.speechSynthesis.speak(utterance);
  };

  return (
    <>
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-50 p-4 bg-teal-600 text-white rounded-full shadow-2xl hover:bg-teal-700 transition-all transform hover:scale-110 active:scale-95 flex items-center justify-center animate-in fade-in slide-in-from-bottom-4"
        >
          <MessageSquare size={26} />
          <div className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full border-2 border-white animate-pulse"></div>
        </button>
      )}

      <div className={`fixed bottom-6 right-6 z-50 w-[90vw] md:w-96 bg-white rounded-2xl shadow-2xl overflow-hidden border border-gray-100 flex flex-col transition-all duration-300 origin-bottom-right ${isOpen ? 'scale-100 opacity-100' : 'scale-0 opacity-0 pointer-events-none'}`} style={{ maxHeight: '600px', height: '70vh' }}>
        
        <div className="bg-gradient-to-r from-teal-600 to-teal-700 p-4 text-white flex justify-between items-center shadow-md">
          <div className="flex items-center space-x-3">
            <div className="bg-white/20 p-2 rounded-full backdrop-blur-sm border border-white/30">
              <Bot size={20} className="text-white" />
            </div>
            <div>
              <h3 className="font-bold text-sm flex items-center gap-1">
                MediBot <Sparkles size={12} className="text-yellow-300" />
              </h3>
              <p className="text-[10px] text-teal-100 font-semibold uppercase tracking-wider">
                Healthcare Assistant
              </p>
            </div>
          </div>
          <button onClick={() => setIsOpen(false)} className="hover:bg-white/10 p-1.5 rounded-lg transition">
            <Minimize2 size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50 scrollbar-hide">
          <div className="text-center text-[10px] text-gray-400 font-black uppercase tracking-widest my-4">Secured Healthcare Support</div>
          
          {messages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
              <div className={`max-w-[85%] p-3.5 rounded-2xl text-sm shadow-sm leading-relaxed relative ${
                msg.sender === 'user' 
                  ? 'bg-teal-600 text-white rounded-br-none' 
                  : 'bg-white text-gray-800 border border-gray-100 rounded-bl-none'
              }`}>
                {msg.text}
                
                <div className="flex items-center justify-between mt-2 gap-2">
                  <div className="flex items-center gap-1">
                    {msg.sender === 'bot' && (
                      <button 
                        onClick={() => handleSpeak(msg.text, msg.id)}
                        className={`p-1 rounded-full transition-colors ${speakingMsgId === msg.id ? 'bg-teal-100 text-teal-600' : 'text-gray-400 hover:bg-gray-100'}`}
                        title="Speak aloud"
                      >
                        {speakingMsgId === msg.id ? <Square size={12} fill="currentColor" /> : <Volume2 size={12} />}
                      </button>
                    )}
                    {speakingMsgId === msg.id && (
                      <Waves size={12} className="text-teal-500 animate-pulse" />
                    )}
                  </div>
                  <div className={`text-[9px] ${msg.sender === 'user' ? 'text-teal-100' : 'text-gray-400'}`}>
                    {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            </div>
          ))}
          
          {isTyping && (
             <div className="flex justify-start animate-in fade-in slide-in-from-left-2 duration-200">
               <div className="bg-white border border-gray-100 p-3.5 rounded-2xl rounded-bl-none shadow-sm flex space-x-2 items-center">
                 <div className="flex space-x-1">
                    <div className="w-1.5 h-1.5 bg-teal-400 rounded-full animate-bounce"></div>
                    <div className="w-1.5 h-1.5 bg-teal-500 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                    <div className="w-1.5 h-1.5 bg-teal-600 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                 </div>
               </div>
             </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={(e) => { e.preventDefault(); handleSend(); }} className="p-3 bg-white border-t border-gray-100 flex flex-col space-y-2">
          {isListening && (
            <div className="flex items-center justify-center space-x-2 py-1">
               <div className="w-2 h-2 bg-red-500 rounded-full animate-ping"></div>
               <span className="text-[10px] font-black text-red-500 uppercase tracking-widest">Bot is Listening...</span>
            </div>
          )}
          <div className="flex items-center space-x-2">
            <div className="flex-1 relative">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Ask about MediLink..."
                className="w-full bg-gray-100 text-gray-800 text-sm rounded-xl pl-4 pr-10 py-3 focus:outline-none focus:ring-2 focus:ring-teal-500 transition-all placeholder-gray-400"
              />
              <button 
                type="button"
                onClick={handleVoiceInput}
                className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-all ${isListening ? 'bg-red-500 text-white shadow-lg animate-pulse' : 'text-gray-400 hover:bg-gray-200'}`}
                title="Voice Input"
              >
                {isListening ? <Mic size={18} /> : <MicOff size={18} />}
              </button>
            </div>
            <button 
              type="submit" 
              disabled={!inputText.trim() || isTyping} 
              className="p-3 bg-teal-600 text-white rounded-xl hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed transition shadow-lg transform active:scale-90"
            >
              <Send size={18} />
            </button>
          </div>
        </form>
      </div>
    </>
  );
};

export default MediBot;
