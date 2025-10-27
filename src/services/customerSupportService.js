import faqDatabase from './faqDatabase.js';
import aiService from './aiService.js';
import externalApiService from './externalApiService.js';

class CustomerSupportService {
  constructor() {
    this.faqDatabase = faqDatabase;
    this.aiService = aiService;
    this.externalApiService = externalApiService;
    this.analyticsEnabled = true;
    this.sessionAnalytics = {
      totalQuestions: 0,
      conversationalQuestions: 0,
      faqQuestions: 0,
      layer1Responses: 0,
      layer2Responses: 0,
      layer3Responses: 0,
      successfulMatches: 0,
      failedMatches: 0,
      externalApiCalls: 0,
      methodCounts: {},
      averageConfidence: 0
    };
  }

  // MAIN DYNAMIC QUESTION HANDLING WITH ALL LAYERS
  async handleQuestion(userQuestion, options = {}) {
    const startTime = Date.now();
    
    const {
      useEmbeddings = false,
      includDebugInfo = false,
      sessionId = null,
      enableLayer2 = true,
      enableLayer3 = true
    } = options;

    try {
      console.log(`🔄 Processing dynamic question: "${userQuestion}"`);
      this.updateAnalytics('totalQuestions', 1);

      // STEP 1: Determine if this is conversational vs FAQ
      const isConversational = this.aiService.isConversationalQuery(userQuestion);
      
      if (isConversational) {
        console.log('💬 Detected conversational query - using conversational layer');
        this.updateAnalytics('conversationalQuestions', 1);
        return await this.handleConversationalQuery(userQuestion, options, startTime);
      } else {
        console.log('📚 Detected FAQ/technical query - using dynamic layers');
        this.updateAnalytics('faqQuestions', 1);
        return await this.handleDynamicQuery(userQuestion, options, startTime);
      }

    } catch (error) {
      console.error('Error in dynamic question handling:', error);
      this.updateAnalytics('failedMatches', 1);

      return {
        success: false,
        response: this.getErrorResponse(error),
        confidence: 0,
        matchedFaq: null,
        matchMethod: 'error',
        cleanQuestion: userQuestion,
        processingTime: Date.now() - startTime,
        sessionId,
        error: error.message
      };
    }
  }

  // Handle dynamic FAQ queries with all layers
  async handleDynamicQuery(userQuestion, options, startTime) {
    const { useEmbeddings, includDebugInfo, sessionId, enableLayer2, enableLayer3 } = options;

    // STEP 1: Reformulate question
    let cleanQuestion = userQuestion;
    if (this.shouldReformulate(userQuestion) && this.aiService.isAIAvailable()) {
      cleanQuestion = await this.aiService.reformulateQuestion(userQuestion);
    } else {
      cleanQuestion = this.basicCleanup(userQuestion);
    }
    
    // STEP 2: Analyze question context
    const context = this.analyzeQuestionContext(cleanQuestion);
    
    // STEP 3: Find FAQ match first
    let questionEmbedding = null;
    if (useEmbeddings && this.aiService.isAIAvailable()) {
      questionEmbedding = await this.aiService.generateEmbedding(cleanQuestion);
    }

    const faqMatch = this.faqDatabase.findBestMatch(
      cleanQuestion,
      questionEmbedding,
      {
        threshold: 0.25,
        includePartialMatches: true
      }
    );

    // STEP 4: LAYER 2 - Fetch external data if needed
    let externalData = {};
    if (enableLayer2) {
      externalData = await this.fetchExternalDataIfNeeded(cleanQuestion, context);
      if (Object.keys(externalData).length > 0) {
        this.updateAnalytics('externalApiCalls', 1);
        this.updateAnalytics('layer2Responses', 1);
      }
    }

    // STEP 5: Decide which layer to use for response
    let finalResponse;
    let responseLayer;
    let confidence = faqMatch.score;

    if (faqMatch.faq || Object.keys(externalData).length > 0) {
      // Use LAYER 1: FAQ data + general knowledge + external data
      this.updateAnalytics('successfulMatches', 1);
      this.updateAnalytics('layer1Responses', 1);
      
      finalResponse = await this.aiService.generateLayer1Response(
        userQuestion,
        cleanQuestion,
        faqMatch.faq,
        confidence,
        context,
        externalData
      );
      responseLayer = 'layer1_faq_external';
      
    } else if (enableLayer3) {
      // Use LAYER 3: Advanced reasoning with empathy
      this.updateAnalytics('layer3Responses', 1);
      
      const allAvailableData = {
        faqData: null,
        externalData,
        conversationContext: this.getConversationTopics(),
        questionAnalysis: context
      };
      
      finalResponse = await this.aiService.generateLayer3Response(
        userQuestion,
        cleanQuestion,
        allAvailableData,
        context
      );
      responseLayer = 'layer3_reasoning';
      confidence = 0.6; // Moderate confidence for reasoning responses
      
    } else {
      // Fallback to no match handling
      this.updateAnalytics('failedMatches', 1);
      return this.handleNoMatch(userQuestion, cleanQuestion, context, startTime, sessionId);
    }

    this.updateAnalytics('methodCounts', faqMatch.method, 1);
    this.updateConfidenceAnalytics(confidence);

    const result = {
      success: true,
      response: finalResponse,
      confidence,
      matchedFaq: faqMatch.faq,
      matchMethod: faqMatch.method,
      responseLayer,
      cleanQuestion,
      processingTime: Date.now() - startTime,
      sessionId,
      isConversational: false,
      externalDataUsed: Object.keys(externalData),
      ...(includDebugInfo && {
        debugInfo: {
          originalQuestion: userQuestion,
          detectedIntents: context.detectedIntents,
          detectedCountry: context.detectedCountry,
          externalData,
          faqMatchScore: faqMatch.score,
          responseLayer,
          aiServiceAvailable: this.aiService.isAIAvailable()
        }
      })
    };

    console.log(`✅ Dynamic query processed (${result.processingTime}ms, ${responseLayer}, ${(confidence * 100).toFixed(1)}%)`);
    return result;
  }

  // Handle conversational queries
  async handleConversationalQuery(userQuestion, options, startTime) {
    const { sessionId, includDebugInfo } = options;
    
    try {
      const context = this.analyzeQuestionContext(userQuestion);
      context.isConversational = true;
      context.isFirstMessage = this.aiService.conversationHistory.length === 0;

      const response = await this.aiService.generateConversationalResponse(userQuestion, context);

      const result = {
        success: true,
        response,
        confidence: 1.0,
        matchedFaq: null,
        matchMethod: 'conversational',
        responseLayer: 'conversational',
        cleanQuestion: userQuestion,
        processingTime: Date.now() - startTime,
        sessionId,
        isConversational: true,
        ...(includDebugInfo && {
          debugInfo: {
            originalQuestion: userQuestion,
            detectedIntents: context.detectedIntents,
            conversationLength: this.aiService.conversationHistory.length,
            aiServiceAvailable: this.aiService.isAIAvailable(),
            isFirstMessage: context.isFirstMessage
          }
        })
      };

      console.log(`✅ Conversational query processed (${result.processingTime}ms)`);
      return result;

    } catch (error) {
      console.error('Error in conversational handling:', error);
      return {
        success: false,
        response: "I'm having trouble right now, but I'm still here to chat! What would you like to talk about?",
        confidence: 0,
        matchedFaq: null,
        matchMethod: 'conversational_error',
        responseLayer: 'conversational_fallback',
        cleanQuestion: userQuestion,
        processingTime: Date.now() - startTime,
        sessionId
      };
    }
  }

  // LAYER 2: Fetch external data based on question analysis
  async fetchExternalDataIfNeeded(question, context) {
    try {
      console.log('🌐 Analyzing need for external data...');
      
      const dataNeeds = this.externalApiService.analyzeExternalDataNeeds(question);
      const relevantData = {};

      // Check if any external data is needed
      const needsExternalData = Object.values(dataNeeds).some(needed => needed);
      
      if (!needsExternalData) {
        return {};
      }

      console.log('📡 Fetching external data...', dataNeeds);

      // Fetch relevant external data
      const externalData = await this.externalApiService.fetchRelevantData(question, context);
      
      if (Object.keys(externalData).length > 0) {
        console.log('✅ External data fetched:', Object.keys(externalData));
        
        // Store in FAQ database cache for future use
        Object.entries(externalData).forEach(([key, data]) => {
          this.faqDatabase.storeDynamicData(`${key}_${context.detectedCountry || 'global'}`, data);
        });
      }

      return externalData;
      
    } catch (error) {
      console.error('Error fetching external data:', error);
      return {};
    }
  }

  // Get conversation topics for context
  getConversationTopics() {
    return this.aiService.conversationHistory
      .filter(msg => msg.role === 'user')
      .map(msg => this.extractTopics(msg.content))
      .flat()
      .slice(-10); // Last 10 topics
  }

  // Extract topics from conversation
  extractTopics(message) {
    const topics = [];
    const messageLower = message.toLowerCase();
    
    if (/\b(ship|deliver|send)\b/.test(messageLower)) topics.push('shipping');
    if (/\b(suspension|shock|strut|spring)\b/.test(messageLower)) topics.push('products');
    if (/\b(return|refund|warranty)\b/.test(messageLower)) topics.push('policy');
    if (/\b(price|cost|currency)\b/.test(messageLower)) topics.push('pricing');
    if (/\b(weather|rain|storm)\b/.test(messageLower)) topics.push('weather');
    if (/\b(stock|available|inventory)\b/.test(messageLower)) topics.push('inventory');
    
    return topics;
  }

  // Enhanced no match handling with dynamic suggestions
  handleNoMatch(userQuestion, cleanQuestion, context, startTime, sessionId) {
    let response = "I don't have specific information about that in my FAQ database, but I'm here to help! ";

    // Use general knowledge approach
    response += "Let me use my general knowledge to assist you. ";

    // Provide intelligent suggestions based on intent
    if (context.detectedIntents.shipping) {
      response += "Since you're asking about shipping, I can help with:\n";
      response += "• International delivery options and timeframes\n";
      response += "• Shipping costs to various countries\n";
      response += "• Tracking and delivery status updates\n";
      response += "• Weather impact on deliveries\n\n";
    } else if (context.detectedIntents.products) {
      response += "For suspension parts information:\n";
      response += "• Complete product catalog and specifications\n";
      response += "• Real-time stock availability\n";
      response += "• Vehicle compatibility matching\n";
      response += "• Performance recommendations\n\n";
    } else if (context.detectedIntents.policy) {
      response += "For policies and procedures:\n";
      response += "• Return and refund processes\n";
      response += "• Warranty coverage details\n";
      response += "• Terms and conditions\n";
      response += "• Purchase protection information\n\n";
    } else if (context.detectedIntents.pricing) {
      response += "For pricing information:\n";
      response += "• Current product prices\n";
      response += "• Currency conversion rates\n";
      response += "• Shipping cost calculations\n";
      response += "• Discount opportunities\n\n";
    } else {
      response += "I can help with:\n";
      response += "• Suspension parts and automotive components\n";
      response += "• International shipping and delivery\n";
      response += "• Live pricing and stock information\n";
      response += "• Weather impact on deliveries\n";
      response += "• Returns, warranties, and policies\n\n";
    }

    // Add encouraging closing
    response += "Would you like me to check live information about any of these topics? I can fetch current data like shipping rates, stock levels, or weather conditions. Or feel free to ask me anything else!";

    const suggestions = this.getSimilarFaqs(cleanQuestion, 3);

    return {
      success: false,
      response,
      confidence: 0,
      matchedFaq: null,
      matchMethod: 'no_match_with_reasoning',
      responseLayer: 'general_knowledge',
      cleanQuestion,
      processingTime: Date.now() - startTime,
      sessionId,
      suggestions
    };
  }

  // Check if question needs reformulation
  shouldReformulate(question) {
    const needsReformulation = [
      /\bu\b/i.test(question),
      /\bur\b/i.test(question),
      /\?\?\?+/.test(question),
      /[a-z]{15,}/.test(question.replace(/\s/g, '')),
      question.split(' ').length < 3,
      /\b(pls|plz|thx|w\/)\b/i.test(question)
    ];
    
    return needsReformulation.some(condition => condition);
  }

  // Basic cleanup without AI
  basicCleanup(question) {
    return question
      .replace(/\bu\b/gi, 'you')
      .replace(/\bur\b/gi, 'your')
      .replace(/\br\b/gi, 'are')
      .replace(/\bpls\b/gi, 'please')
      .replace(/\bplz\b/gi, 'please')
      .replace(/\bthx\b/gi, 'thanks')
      .replace(/\bw\/\b/gi, 'with')
      .replace(/\?{2,}/g, '?')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  // Enhanced context analysis
  analyzeQuestionContext(question) {
    const detectedIntents = this.faqDatabase.analyzeIntent(question);
    const detectedCountry = this.faqDatabase.detectCountry(question);
    const detectedCategory = this.faqDatabase.detectCategory(question);
    
    return {
      detectedIntents,
      detectedCountry,
      detectedCategory,
      questionLength: question.length,
      wordCount: question.split(/\s+/).length,
      hasQuestionMark: question.includes('?'),
      isConversational: this.aiService.isConversationalQuery(question),
      urgencyLevel: this.detectUrgency(question),
      technicalLevel: this.detectTechnicalLevel(question),
      timestamp: new Date().toISOString()
    };
  }

  // Detect urgency level in question
  detectUrgency(question) {
    const urgentWords = /\b(urgent|asap|immediately|emergency|rush|quick|fast|need.*now)\b/i;
    const highPriorityWords = /\b(important|priority|deadline|soon)\b/i;
    
    if (urgentWords.test(question)) return 'high';
    if (highPriorityWords.test(question)) return 'medium';
    return 'normal';
  }

  // Detect technical level
  detectTechnicalLevel(question) {
    const technicalTerms = /\b(torque|specification|compatibility|installation|mounting|diameter|thread|viscosity)\b/i;
    const basicTerms = /\b(price|cost|ship|delivery|return|buy|order)\b/i;
    
    if (technicalTerms.test(question)) return 'technical';
    if (basicTerms.test(question)) return 'basic';
    return 'general';
  }

  // Get similar FAQs for suggestions
  getSimilarFaqs(question, limit = 3) {
    const keywordMatch = this.faqDatabase.findByKeywordMatch(question, { threshold: 0.1 });
    
    if (keywordMatch.faq) {
      return this.faqDatabase.getFaqsByCategory(keywordMatch.faq.category)
        .slice(0, limit);
    }

    return this.faqDatabase.getFaqsByPriority('high').slice(0, limit);
  }

  // Enhanced error response
  getErrorResponse(error) {
    if (error.message.includes('rate limit') || error.status === 429) {
      return "I'm experiencing high traffic right now, but don't worry! I can still help using my enhanced knowledge base and can fetch live information like shipping rates, stock levels, and weather data. What would you like to know?";
    }

    return "I'm having some technical difficulties, but I'm still here to help! I can access my knowledge base and fetch live information. What can I assist you with today?";
  }

  // Initialize with dynamic capabilities
  async initialize() {
    console.log('🚀 Initializing Dynamic Customer Support Service...');
    
    // Initialize FAQ database
    const faqStats = this.faqDatabase.getStatistics();
    console.log('📊 FAQ Database Statistics:', faqStats);

    // Initialize external API service
    console.log('🌐 External API Service ready');
    
    // Initialize AI service
    console.log('🤖 Dynamic AI Service with multiple layers ready');
    console.log('✅ Layer 1: FAQ + General Knowledge + External Data');
    console.log('✅ Layer 2: Live API Integration (Weather, Currency, Stock, Shipping)');
    console.log('✅ Layer 3: Advanced Reasoning + Empathy');
    
    console.log('✅ Dynamic Customer Support Service initialized');
    
    // Clear any previous conversation for fresh start
    this.aiService.clearConversationHistory();
    
    return true;
  }

  // Enhanced analytics methods
  updateAnalytics(metric, value, increment = false) {
    if (!this.analyticsEnabled) return;

    if (increment) {
      this.sessionAnalytics[metric] = (this.sessionAnalytics[metric] || 0) + value;
    } else if (metric === 'methodCounts') {
      this.sessionAnalytics.methodCounts[value] = (this.sessionAnalytics.methodCounts[value] || 0) + 1;
    } else {
      this.sessionAnalytics[metric] = (this.sessionAnalytics[metric] || 0) + value;
    }
  }

  updateConfidenceAnalytics(confidence) {
    if (this.sessionAnalytics.successfulMatches === 0) {
      this.sessionAnalytics.averageConfidence = confidence;
    } else {
      const current = this.sessionAnalytics.averageConfidence;
      const total = this.sessionAnalytics.successfulMatches;
      this.sessionAnalytics.averageConfidence = (current * (total - 1) + confidence) / total;
    }
  }

  // Enhanced analytics with layer information
  getAnalytics() {
    const successRate = this.sessionAnalytics.totalQuestions > 0 
      ? (this.sessionAnalytics.successfulMatches / this.sessionAnalytics.totalQuestions * 100).toFixed(1)
      : 0;

    const conversationRate = this.sessionAnalytics.totalQuestions > 0
      ? (this.sessionAnalytics.conversationalQuestions / this.sessionAnalytics.totalQuestions * 100).toFixed(1)
      : 0;

    const layer1Usage = this.sessionAnalytics.totalQuestions > 0
      ? (this.sessionAnalytics.layer1Responses / this.sessionAnalytics.totalQuestions * 100).toFixed(1)
      : 0;

    const layer2Usage = this.sessionAnalytics.totalQuestions > 0
      ? (this.sessionAnalytics.layer2Responses / this.sessionAnalytics.totalQuestions * 100).toFixed(1)
      : 0;

    const layer3Usage = this.sessionAnalytics.totalQuestions > 0
      ? (this.sessionAnalytics.layer3Responses / this.sessionAnalytics.totalQuestions * 100).toFixed(1)
      : 0;

    return {
      ...this.sessionAnalytics,
      successRate: `${successRate}%`,
      conversationRate: `${conversationRate}%`,
      layer1Usage: `${layer1Usage}%`,
      layer2Usage: `${layer2Usage}%`,
      layer3Usage: `${layer3Usage}%`,
      averageConfidence: `${(this.sessionAnalytics.averageConfidence * 100).toFixed(1)}%`,
      externalApiEfficiency: this.sessionAnalytics.externalApiCalls > 0 ? 
        `${((this.sessionAnalytics.layer2Responses / this.sessionAnalytics.externalApiCalls) * 100).toFixed(1)}%` : '0%'
    };
  }

  // Enhanced testing with all layers
  async testQuestions(questions = []) {
    console.log('🧪 Running dynamic multi-layer AI tests...');
    
    const defaultQuestions = [
      "Hello! How are you?", // Conversational
      "do you ship to Turkey?", // Layer 1 - FAQ
      "what's the weather like for delivery?", // Layer 2 - External API
      "I'm frustrated with shipping delays, can you help?", // Layer 3 - Reasoning + Empathy
      "how much is shipping in euros?", // Layer 2 - Currency + FAQ
      "suspension parts available in stock?", // Layer 2 - Stock API
      "thank you for your help!", // Conversational
    ];

    const testQuestions = questions.length > 0 ? questions : defaultQuestions;
    const results = [];

    for (const question of testQuestions) {
      console.log(`\n🔍 Testing: "${question}"`);
      const result = await this.handleQuestion(question, { 
        includDebugInfo: true,
        useEmbeddings: false,
        enableLayer2: true,
        enableLayer3: true
      });
      
      const type = result.isConversational ? '💬' : '🧠';
      const layer = result.responseLayer || 'unknown';
      console.log(`📊 Result: ${result.success ? '✅' : '❌'} ${type} | Layer: ${layer} | Confidence: ${(result.confidence * 100).toFixed(1)}%`);
      
      if (result.externalDataUsed && result.externalDataUsed.length > 0) {
        console.log(`🌐 External data used: ${result.externalDataUsed.join(', ')}`);
      }
      
      results.push(result);
      
      // Add delay between tests
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    console.log('\n📈 Dynamic Test Summary:', this.getAnalytics());
    return results;
  }

  // Enhanced service status
  getServiceStatus() {
    return {
      faqDatabase: {
        totalFaqs: this.faqDatabase.faqs.length,
        withEmbeddings: this.faqDatabase.faqs.filter(f => f.embedding).length,
        dynamicDataEntries: this.faqDatabase.dynamicData?.size || 0
      },
      aiService: this.aiService.getStatus(),
      externalApiService: {
        available: true,
        cacheStats: this.externalApiService.getCacheStats()
      },
      analytics: this.getAnalytics(),
      layers: {
        layer1: 'FAQ + General Knowledge + External Data',
        layer2: 'Live API Integration (Weather, Currency, Stock, Shipping)',
        layer3: 'Advanced Reasoning + Empathy',
        conversational: 'Natural Chat Interface'
      },
      conversational: {
        enabled: true,
        personality: this.aiService.personality,
        conversationLength: this.aiService.conversationHistory.length
      },
      initialized: true
    };
  }

  // Clear conversation history
  clearConversation() {
    this.aiService.clearConversationHistory();
    console.log('🗑️ Conversation cleared');
  }

  // Clear external API cache
  clearExternalCache() {
    this.externalApiService.clearCache();
    console.log('🗑️ External API cache cleared');
  }

  // Reset rate limits
  resetRateLimits() {
    this.aiService.resetRateLimit();
    console.log('🔄 Rate limits reset');
  }

  // Manual FAQ addition for dynamic learning
  async addDynamicFaq(question, answer, category = 'general') {
    const newFaq = this.faqDatabase.addFaq({
      question,
      answer,
      category,
      subcategory: 'dynamic',
      keywords: this.extractKeywords(question + ' ' + answer),
      priority: 'medium',
      tags: ['dynamic', 'user-generated']
    });

    console.log(`➕ Dynamic FAQ added: #${newFaq.id}`);
    return newFaq;
  }

  // Extract keywords for dynamic FAQ
  extractKeywords(text) {
    const words = text.toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(word => word.length > 3)
      .filter(word => !this.faqDatabase.stopWords.has(word));
    
    return [...new Set(words)].slice(0, 10); // Unique keywords, max 10
  }
}

// Export singleton instance
export const customerSupportService = new CustomerSupportService();
export default customerSupportService;