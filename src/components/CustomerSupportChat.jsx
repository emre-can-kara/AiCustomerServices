import { useState, useEffect, useRef } from 'react';
import customerSupportService from '../services/customerSupportService.js';
import './CustomerSupportChat.css';

function CustomerSupportChat() {
  // State management
  const [messages, setMessages] = useState([
    { 
      id: 1, 
      text: "👋 Hi there! I'm Alex, your friendly AI assistant! I'm here to help with suspension parts, shipping questions, or just to have a chat. How are you doing today?", 
      sender: 'bot', 
      timestamp: Date.now(),
      confidence: 1.0,
      matchMethod: 'greeting',
      isConversational: true
    }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [useEmbeddings, setUseEmbeddings] = useState(false);
  const [showDebugInfo, setShowDebugInfo] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);    
  const [serviceStatus, setServiceStatus] = useState(null);
  const [rateLimitWarning, setRateLimitWarning] = useState(false);
  const [sessionId] = useState(() => `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`);

  // Refs
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Initialize service on component mount
  useEffect(() => {
    const initializeService = async () => {
      try {
        console.log('🚀 Initializing Conversational Customer Support...');
        await customerSupportService.initialize();
        
        const status = customerSupportService.getServiceStatus();
        setServiceStatus(status);
        setIsInitialized(true);
        
        console.log('✅ Conversational AI ready!');
      } catch (error) {
        console.error('❌ Service initialization failed:', error);
        setIsInitialized(true);
      }
    };

    initializeService();
  }, []);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Focus input when loading completes
  useEffect(() => {
    if (!isLoading && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isLoading]);

  // Check rate limit status
  useEffect(() => {
    const checkRateLimit = () => {
      const hasRateLimit = sessionStorage.getItem('openai_rate_limit') === 'true';
      setRateLimitWarning(hasRateLimit);
    };

    checkRateLimit();
    const interval = setInterval(checkRateLimit, 5000);
    return () => clearInterval(interval);
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!inputValue.trim() || isLoading) return;

    const userMessage = {
      id: Date.now(),
      text: inputValue.trim(),
      sender: 'user',
      timestamp: Date.now()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputValue('');
    setIsLoading(true);

    try {
      const result = await customerSupportService.handleQuestion(
        userMessage.text, 
        { 
          useEmbeddings, 
          includDebugInfo: showDebugInfo,
          sessionId 
        }
      );
      
      const botMessage = {
        id: Date.now() + 1,
        text: result.response,
        sender: 'bot',
        timestamp: Date.now(),
        confidence: result.confidence,
        matchedFaq: result.matchedFaq,
        cleanQuestion: result.cleanQuestion,
        matchMethod: result.matchMethod,
        processingTime: result.processingTime,
        debugInfo: result.debugInfo,
        suggestions: result.suggestions,
        isConversational: result.isConversational || false
      };

      setMessages(prev => [...prev, botMessage]);

      // Update service status
      const newStatus = customerSupportService.getServiceStatus();
      setServiceStatus(newStatus);

    } catch (error) {
      console.error('Error getting response:', error);
      const errorMessage = {
        id: Date.now() + 1,
        text: "I'm having a little trouble right now, but I'm still here! What would you like to chat about?",
        sender: 'bot',
        timestamp: Date.now(),
        confidence: 0,
        matchMethod: 'error',
        isConversational: true
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickTest = async () => {
    const testQuestions = [
      "Hello! How are you?",
      "what suspension parts do you have?",
      "do you ship to Turkey?",
      "thank you!"
    ];

    for (const question of testQuestions) {
      setInputValue(question);
      await new Promise(resolve => setTimeout(resolve, 100));
      
      const event = { preventDefault: () => {} };
      await handleSubmit(event);
      
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  };

  const handleClearConversation = () => {
    customerSupportService.clearConversation();
    setMessages([
      { 
        id: Date.now(), 
        text: "👋 Hi again! I'm Alex. It's great to see you back! How can I help you today?", 
        sender: 'bot', 
        timestamp: Date.now(),
        confidence: 1.0,
        matchMethod: 'greeting',
        isConversational: true
      }
    ]);
  };

  const handleSuggestionClick = (suggestion) => {
    setInputValue(suggestion);
    inputRef.current?.focus();
  };

  const formatTime = (timestamp) => {
    return new Date(timestamp).toLocaleTimeString([], { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  const getConfidenceColor = (confidence) => {
    if (confidence >= 0.8) return '#28a745';
    if (confidence >= 0.6) return '#ffc107';
    if (confidence >= 0.4) return '#fd7e14';
    return '#dc3545';
  };

  const getMethodIcon = (method) => {
    const icons = {
      'conversational': '💬',
      'semantic': '🧠',
      'semantic_primary': '🎯',
      'keyword': '🔍',
      'keyword_primary': '🔍',
      'intent_shipping': '📦',
      'intent_products': '🔧',
      'intent_policy': '📋',
      'no_match': '❓',
      'no_match_conversational': '🤔',
      'error': '⚠️',
      'greeting': '👋'
    };
    return icons[method] || '🤖';
  };

  const getMessageTypeIndicator = (message) => {
    if (message.isConversational) {
      return <span className="message-type conversational">💬 Chat</span>;
    } else if (message.matchedFaq) {
      return <span className="message-type faq">📚 FAQ</span>;
    }
    return null;
  };

  if (!isInitialized) {
    return (
      <div className="chat-container loading-container">
        <div className="loading-content">
          <div className="loading-spinner"></div>
          <h3>Initializing Conversational AI...</h3>
          <p>Setting up Alex, your friendly AI assistant</p>
        </div>
      </div>
    );
  }

  return (
    <div className="chat-container">
      {/* Header */}
      <div className="chat-header">
        <div className="header-main">
          <h2>🤖 Alex - AI Assistant</h2>
          <div className="status-indicators">
            <span className={`status-badge ${serviceStatus?.aiService?.available ? 'active' : 'inactive'}`}>
              AI {serviceStatus?.aiService?.available ? '✅' : '❌'}
            </span>
            <span className="status-badge active">
              💬 Conversational ✅
            </span>
            <span className="status-badge active">
              FAQ ✅ ({serviceStatus?.faqDatabase?.totalFaqs})
            </span>
          </div>
        </div>
        
        <div className="chat-controls">
          <label className="control-item">
            <input
              type="checkbox"
              checked={useEmbeddings}
              onChange={(e) => setUseEmbeddings(e.target.checked)}
              disabled={!serviceStatus?.aiService?.available}
            />
            <span>Enhanced Search {useEmbeddings ? '🧠' : '🔍'}</span>
          </label>
          
          <label className="control-item">
            <input
              type="checkbox"
              checked={showDebugInfo}
              onChange={(e) => setShowDebugInfo(e.target.checked)}
            />
            <span>Debug Info 🔧</span>
          </label>
          
          <button onClick={handleQuickTest} className="test-btn" disabled={isLoading}>
            🧪 Demo Chat
          </button>
          
          <button onClick={handleClearConversation} className="test-btn">
            🗑️ Clear Chat
          </button>
          
          <button 
            onClick={() => {
              customerSupportService.aiService.resetRateLimit();
              setRateLimitWarning(false);
            }} 
            className="test-btn"
            disabled={!rateLimitWarning}
          >
            🔄 Reset Limits
          </button>
        </div>
      </div>

      {/* Rate limit warning */}
      {rateLimitWarning && (
        <div className="rate-limit-warning">
          <span className="warning-icon">⚠️</span>
          OpenAI rate limit active. Using enhanced conversational fallbacks for optimal experience.
        </div>
      )}

      {/* Messages */}
      <div className="chat-messages">
        {messages.map((message) => (
          <div key={message.id} className={`message ${message.sender}`}>
            <div className="message-content">
              <div className="message-header">
                <div className="message-text">
                  {message.text}
                </div>
                {message.sender === 'bot' && getMessageTypeIndicator(message)}
              </div>
              
              {/* Suggestions */}
              {message.suggestions && message.suggestions.length > 0 && (
                <div className="suggestions">
                  <p><strong>💡 You might also ask:</strong></p>
                  {message.suggestions.map((suggestion, index) => (
                    <button
                      key={index}
                      className="suggestion-btn"
                      onClick={() => handleSuggestionClick(suggestion.question)}
                    >
                      {suggestion.question}
                    </button>
                  ))}
                </div>
              )}

              {/* Debug Info */}
              {showDebugInfo && message.confidence !== undefined && (
                <div className="debug-info">
                  <div className="debug-row">
                    <span className="debug-label">Type:</span>
                    <span className="debug-value">
                      {getMethodIcon(message.matchMethod)} {message.matchMethod}
                    </span>
                  </div>
                  
                  <div className="debug-row">
                    <span className="debug-label">Confidence:</span>
                    <span 
                      className="debug-value confidence"
                      style={{ color: getConfidenceColor(message.confidence) }}
                    >
                      {(message.confidence * 100).toFixed(1)}%
                    </span>
                  </div>

                  {message.processingTime && (
                    <div className="debug-row">
                      <span className="debug-label">Time:</span>
                      <span className="debug-value">{message.processingTime}ms</span>
                    </div>
                  )}

                  {message.isConversational !== undefined && (
                    <div className="debug-row">
                      <span className="debug-label">Mode:</span>
                      <span className="debug-value">
                        {message.isConversational ? '💬 Conversational' : '📚 FAQ'}
                      </span>
                    </div>
                  )}

                  {message.cleanQuestion && message.cleanQuestion !== message.text && (
                    <div className="debug-row">
                      <span className="debug-label">Cleaned:</span>
                      <span className="debug-value">"{message.cleanQuestion}"</span>
                    </div>
                  )}

                  {message.matchedFaq && (
                    <div className="debug-row">
                      <span className="debug-label">FAQ:</span>
                      <span className="debug-value">
                        #{message.matchedFaq.id} ({message.matchedFaq.category})
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>      
            
            <div className="message-time">
              {formatTime(message.timestamp)}
            </div>
          </div>
        ))}
        
        {/* Loading indicator */}
        {isLoading && (
          <div className="message bot loading">
            <div className="message-content">
              <div className="typing-indicator">
                <span></span>
                <span></span>
                <span></span>   
              </div>
              <div className="loading-text">
                Alex is thinking...
              </div>
            </div>
          </div>
        )}
        
        <div ref={messagesEndRef} />
      </div>

      {/* Input form */}
      <form onSubmit={handleSubmit} className="chat-input-form">
        <div className="input-container">
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Say hello, ask about suspension parts, or just chat..."
            className="chat-input"
            disabled={isLoading}
            maxLength={500}
          />
          <button 
            type="submit" 
            className="chat-send-btn" 
            disabled={isLoading || !inputValue.trim()}
          >
            {isLoading ? '⏳' : '💬'} Send
          </button>
        </div>
        
        {/* Enhanced analytics footer */}
        {serviceStatus?.analytics && (
          <div className="analytics-footer">
            <span>💬 Conversations: {serviceStatus.analytics.conversationalQuestions}</span>
            <span>📚 FAQ: {serviceStatus.analytics.faqQuestions}</span>
            <span>Success: {serviceStatus.analytics.successRate}</span>
            {serviceStatus.conversational?.conversationLength > 0 && (
              <span>📝 History: {serviceStatus.conversational.conversationLength} messages</span>
            )}
          </div>
        )}
      </form>
    </div>
  );
}

export default CustomerSupportChat;