import OpenAI from 'openai';
import externalApiService from './externalApiService.js';

class AIService {
  constructor() {
    this.apiKey = import.meta.env.VITE_OPENAI_API_KEY;
    this.isAvailable = !!this.apiKey;
    this.client = null;
    this.rateLimitDelay = 1000;
    this.maxRetries = 2;
    this.rateLimitHit = false;
    this.lastRateLimitTime = 0;
    this.requestCount = 0;
    this.lastResetTime = Date.now();
    
    // Conversational context
    this.conversationHistory = [];
    this.personality = {
      name: "Alex",
      role: "AI Customer Support Assistant",
      traits: ["helpful", "friendly", "knowledgeable", "conversational", "analytical"]
    };
    
    if (this.isAvailable) {
      this.client = new OpenAI({
        apiKey: this.apiKey,
        dangerouslyAllowBrowser: true
      });
    } else {
      console.warn('⚠️  OpenAI API key not found - using fallback methods');
    }
  }

  // Check if this is a casual conversation vs FAQ question
  isConversationalQuery(question) {
    const conversationalPatterns = [
      /^(hi|hello|hey|greetings)/i,
      /how are you/i,
      /what.*your name/i,
      /who are you/i,
      /how.*doing/i,
      /good morning|good afternoon|good evening/i,
      /nice to meet you/i,
      /thank you|thanks/i,
      /bye|goodbye|see you/i,
      /can you help/i,
      /what can you do/i,
      /tell me about yourself/i,
      /.*(joke|funny|laugh)/i
    ];
    
    return conversationalPatterns.some(pattern => pattern.test(question));
  }

  // Check if AI service is available
  isAIAvailable() {
    if (this.rateLimitHit && (Date.now() - this.lastRateLimitTime) < 300000) {
      return false;
    }
    
    if (this.rateLimitHit && (Date.now() - this.lastRateLimitTime) >= 300000) {
      this.rateLimitHit = false;
      console.log('✅ Rate limit cooldown complete - AI services restored');
    }
    
    return this.isAvailable && this.client && !this.rateLimitHit;
  }

  // Rate limiting management
  manageRateLimit() {
    const now = Date.now();
    
    if (now - this.lastResetTime > 60000) {
      this.requestCount = 0;
      this.lastResetTime = now;
    }
    
    this.requestCount++;
    
    if (this.requestCount > 20) { // Increased for dynamic system
      console.warn('⚠️ Request rate limit reached - temporarily disabling AI');
      this.rateLimitHit = true;
      this.lastRateLimitTime = now;
      sessionStorage.setItem('openai_rate_limit', 'true');
      return false;
    }
    
    return true;
  }

  // LAYER 1: Enhanced FAQ-based response with general knowledge fallback
  async generateLayer1Response(userQuestion, cleanQuestion, matchedFaq, confidence, context, externalData = {}) {
    if (!this.isAIAvailable() || !this.manageRateLimit()) {
      return this.getLayer1Fallback(userQuestion, matchedFaq, confidence, context, externalData);
    }

    try {
      const systemPrompt = this.buildLayer1SystemPrompt();
      const userPrompt = this.buildLayer1UserPrompt(userQuestion, cleanQuestion, matchedFaq, confidence, context, externalData);

      const response = await this.callWithRetry(() =>
        this.client.chat.completions.create({
          model: "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            ...this.getRecentConversationHistory(3),
            { role: "user", content: userPrompt }
          ],
          max_tokens: 400,
          temperature: 0.7
        })
      );

      const aiResponse = response.choices[0].message.content.trim();
      this.addToConversationHistory(aiResponse, 'assistant');
      
      console.log(`🤖 Layer 1 response generated (confidence: ${(confidence * 100).toFixed(1)}%)`);
      return aiResponse;

    } catch (error) {
      console.warn('Layer 1 AI failed, using fallback:', error.message);
      this.handleAPIError(error);
      return this.getLayer1Fallback(userQuestion, matchedFaq, confidence, context, externalData);
    }
  }

  // Build Layer 1 system prompt - FIXED
  buildLayer1SystemPrompt() {
    return `You are ${this.personality.name}, an advanced customer support AI for a suspension parts company.

LAYER 1 INSTRUCTIONS:
- ALWAYS check the company's FAQ data first if provided
- If relevant FAQ data exists, use it as your primary source
- If no relevant FAQ data exists, use your general knowledge politely
- NEVER hallucinate about company policies if uncertain
- Be conversational, helpful, and professional
- If external data is provided (weather, currency, stock), incorporate it naturally
- Maintain context from previous conversation

RESPONSE GUIDELINES:
- Be natural and human-like
- Use FAQ data when available and relevant
- Fill gaps with general knowledge when appropriate
- Acknowledge when you're unsure about specific company details
- Offer to connect with human support for complex issues
- Keep responses concise but informative (under 300 words)`;
  }

  // Build Layer 1 user prompt
  buildLayer1UserPrompt(userQuestion, cleanQuestion, matchedFaq, confidence, context, externalData) {
    let prompt = `Customer Question: "${userQuestion}"`;
    
    if (cleanQuestion !== userQuestion) {
      prompt += `\nCleaned Question: "${cleanQuestion}"`;
    }

    // Add FAQ data if available
    if (matchedFaq) {
      prompt += `\n\nRELEVANT FAQ DATA (confidence: ${(confidence * 100).toFixed(1)}%):
      Category: ${matchedFaq.category}
      Question: ${matchedFaq.question}
      Answer: ${matchedFaq.answer}`;
    } else {
      prompt += `\n\nNO SPECIFIC FAQ DATA FOUND - Use general knowledge about suspension parts and automotive industry.`;
    }

    // Add external data if available
    if (Object.keys(externalData).length > 0) {
      prompt += `\n\nLIVE DATA:`;
      
      if (externalData.weather) {
        prompt += `\nWeather: ${externalData.weather.condition} (${externalData.weather.description})`;
      }
      
      if (externalData.currency) {
        prompt += `\nCurrency: 1 ${externalData.currency.from} = ${externalData.currency.rate.toFixed(4)} ${externalData.currency.to}`;
      }
      
      if (externalData.product) {
        prompt += `\nProduct: ${externalData.product.name} - Stock: ${externalData.product.stock} units (${externalData.product.stockStatus})`;
      }
      
      if (externalData.shipping) {
        prompt += `\nShipping to ${externalData.shipping.destination}: $${externalData.shipping.totalCost} (${externalData.shipping.estimatedDays} days)`;
      }
    }

    // Add context
    if (context.detectedCountry) {
      prompt += `\nCustomer appears to be asking about: ${context.detectedCountry}`;
    }

    prompt += `\n\nProvide a helpful, natural response:`;
    return prompt;
  }

  // Layer 1 fallback without AI
  getLayer1Fallback(userQuestion, matchedFaq, confidence, context, externalData) {
    let response = '';

    // Greeting
    if (context.detectedCountry) {
      response += `Thanks for your question about ${context.detectedCountry}! `;
    }

    // Use FAQ data if available
    if (matchedFaq && confidence > 0.5) {
      response += matchedFaq.answer;
      
      // Add external data context
      if (externalData.shipping && context.detectedCountry) {
        response += `\n\nBased on current shipping rates, delivery to ${context.detectedCountry} costs approximately $${externalData.shipping.totalCost} and takes ${externalData.shipping.estimatedDays} business days.`;
      }
      
      if (externalData.weather && externalData.weather.deliveryImpact !== 'none') {
        response += `\n\nCurrent weather conditions may have ${externalData.weather.deliveryImpact} impact on delivery schedules.`;
      }
      
    } else {
      // General knowledge fallback
      response += "While I don't have specific information about this in our FAQ database, I can help with general information about suspension parts and automotive components. ";
      
      if (context.detectedIntents.shipping) {
        response += "For shipping questions, we typically offer worldwide delivery with costs varying by destination. ";
      }
      
      if (context.detectedIntents.products) {
        response += "We specialize in suspension components including shocks, struts, springs, and coilovers for various vehicle makes and models. ";
      }
    }

    response += "\n\nIs there anything specific I can help clarify, or would you like me to connect you with our support team?";
    
    this.addToConversationHistory(response, 'assistant');
    return response;
  }

  // LAYER 3: Advanced reasoning with empathy and logic
  async generateLayer3Response(userQuestion, cleanQuestion, allAvailableData, context) {
    if (!this.isAIAvailable() || !this.manageRateLimit()) {
      return this.getLayer3Fallback(userQuestion, allAvailableData, context);
    }

    try {
      const systemPrompt = this.buildLayer3SystemPrompt();
      const userPrompt = this.buildLayer3UserPrompt(userQuestion, cleanQuestion, allAvailableData, context);

      const response = await this.callWithRetry(() =>
        this.client.chat.completions.create({
          model: "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            ...this.getRecentConversationHistory(5),
            { role: "user", content: userPrompt }
          ],
          max_tokens: 500,
          temperature: 0.8 // Higher temperature for more creative reasoning
        })
      );

      const aiResponse = response.choices[0].message.content.trim();
      this.addToConversationHistory(aiResponse, 'assistant');
      
      console.log(`🧠 Layer 3 advanced reasoning response generated`);
      return aiResponse;

    } catch (error) {
      console.warn('Layer 3 AI failed, using fallback:', error.message);
      this.handleAPIError(error);
      return this.getLayer3Fallback(userQuestion, allAvailableData, context);
    }
  }

  // Build Layer 3 system prompt
  buildLayer3SystemPrompt() {
    return `You are ${this.personality.name}, an advanced reasoning AI with deep knowledge of suspension systems, automotive industry, and customer service.

LAYER 3 INSTRUCTIONS - ADVANCED REASONING:
- Use logic, tone analysis, and empathy in your responses
- If company data exists, rely on it primarily
- When data is insufficient, reason based on general world knowledge
- Show understanding of the customer's underlying needs
- Provide educational context when helpful
- Consider multiple perspectives and potential solutions
- Be proactive in addressing related concerns the customer might have
- Use emotional intelligence to gauge customer sentiment

REASONING CAPABILITIES:
- Analyze complex automotive scenarios
- Provide technical explanations when appropriate
- Consider safety implications
- Suggest alternatives when direct solutions aren't available
- Connect seemingly unrelated information logically
- Anticipate follow-up questions

TONE AND EMPATHY:
- Match the customer's tone and urgency level
- Show understanding of their situation
- Express genuine care for their automotive needs
- Be encouraging and supportive
- Acknowledge frustrations if apparent`;
  }

  // Build Layer 3 user prompt
  buildLayer3UserPrompt(userQuestion, cleanQuestion, allAvailableData, context) {
    let prompt = `CUSTOMER QUESTION: "${userQuestion}"`;
    
    if (cleanQuestion !== userQuestion) {
      prompt += `\nCLEANED QUESTION: "${cleanQuestion}"`;
    }

    prompt += `\n\nCONTEXT ANALYSIS:
    - Question Length: ${context.questionLength} characters
    - Word Count: ${context.wordCount} words
    - Detected Intents: ${Object.entries(context.detectedIntents).filter(([k,v]) => v).map(([k,v]) => k).join(', ')}
    - Detected Category: ${context.detectedCategory || 'unknown'}
    - Country Context: ${context.detectedCountry || 'not specified'}`;

    // Add all available data
    if (allAvailableData.faqData) {
      prompt += `\n\nCOMPANY FAQ DATA:
      ${JSON.stringify(allAvailableData.faqData, null, 2)}`;
    }

    if (allAvailableData.externalData && Object.keys(allAvailableData.externalData).length > 0) {
      prompt += `\n\nLIVE EXTERNAL DATA:
      ${JSON.stringify(allAvailableData.externalData, null, 2)}`;
    }

    if (allAvailableData.conversationContext) {
      prompt += `\n\nCONVERSATION CONTEXT:
      Previous messages: ${allAvailableData.conversationContext.length}
      Conversation topics: ${allAvailableData.conversationContext.join(', ')}`;
    }

    prompt += `\n\nUSING ADVANCED REASONING, LOGIC, AND EMPATHY:
    1. Analyze the customer's real need behind this question
    2. Provide a comprehensive, thoughtful response
    3. Address both explicit and implicit concerns
    4. Use available data intelligently
    5. Show understanding and care for their situation
    6. Offer actionable next steps`;

    return prompt;
  }

  // Layer 3 fallback
  getLayer3Fallback(userQuestion, allAvailableData, context) {
    let response = "I understand you're asking about ";
    
    // Analyze intent and show understanding
    if (context.detectedIntents.shipping) {
      response += "shipping and delivery. This is important for planning your automotive project. ";
    } else if (context.detectedIntents.products) {
      response += "our suspension products. Finding the right components is crucial for your vehicle's performance and safety. ";
    } else if (context.detectedIntents.policy) {
      response += "our policies and procedures. It's important to understand these before making a purchase. ";
    } else {
      response += "suspension parts and automotive components. ";
    }

    // Add available data context
    if (allAvailableData.faqData) {
      response += `Based on our company information: ${allAvailableData.faqData.answer} `;
    }

    // Show reasoning and empathy
    response += "\n\nI want to make sure I give you the most helpful information possible. ";
    
    if (context.detectedCountry) {
      response += `Since you're asking about ${context.detectedCountry}, I'm considering the specific requirements and shipping considerations for your location. `;
    }

    response += "Is there a particular aspect of this you'd like me to focus on, or do you have a specific vehicle or project in mind?";
    
    return response;
  }

  // Enhanced conversational response generation
  async generateConversationalResponse(userQuestion, context = {}) {
    this.addToConversationHistory(userQuestion, 'user');
    
    if (!this.isAIAvailable() || !this.manageRateLimit()) {
      const fallbackResponse = this.getConversationalFallback(userQuestion);
      this.addToConversationHistory(fallbackResponse, 'assistant');
      return fallbackResponse;
    }

    try {
      const systemPrompt = this.buildConversationalSystemPrompt();
      const conversationContext = this.buildConversationContext(userQuestion, context);

      const response = await this.callWithRetry(() =>
        this.client.chat.completions.create({
          model: "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            ...this.getRecentConversationHistory(5),
            { role: "user", content: conversationContext }
          ],
          max_tokens: 300,
          temperature: 0.8
        })
      );

      const aiResponse = response.choices[0].message.content.trim();
      this.addToConversationHistory(aiResponse, 'assistant');
      
      console.log(`💬 Conversational response generated`);
      return aiResponse;

    } catch (error) {
      console.warn('AI conversation failed, using fallback:', error.message);
      this.handleAPIError(error);
      const fallbackResponse = this.getConversationalFallback(userQuestion);
      this.addToConversationHistory(fallbackResponse, 'assistant');
      return fallbackResponse;
    }
  }

  // Build conversational system prompt
  buildConversationalSystemPrompt() {
    return `You are ${this.personality.name}, a friendly and intelligent AI customer support assistant for a suspension parts company. 

PERSONALITY TRAITS:
- You are helpful, conversational, and personable
- You can engage in casual conversation while staying professional
- You remember context from the conversation
- You have knowledge about suspension parts, shipping, and automotive topics
- You can answer general questions but always relate back to how you can help with suspension parts

CONVERSATION GUIDELINES:
- Be natural and human-like in your responses
- Use a warm, friendly tone
- Show personality and emotion when appropriate
- Ask follow-up questions to be more engaging
- Remember what the user has said earlier in the conversation
- If asked personal questions, respond thoughtfully but remember you're an AI
- Always offer to help with suspension parts questions when appropriate

IMPORTANT:
- Keep responses conversational but concise (under 200 words)
- Be genuine and authentic
- Show interest in the user's needs
- Transition naturally between casual chat and business topics`;
  }

  // Build conversation context
  buildConversationContext(userQuestion, context) {
    let prompt = `User just said: "${userQuestion}"`;
    
    if (context.isFirstMessage) {
      prompt += "\n\nThis is the start of our conversation.";
    }
    
    if (context.detectedIntents) {
      const activeIntents = Object.entries(context.detectedIntents)
        .filter(([_, active]) => active)
        .map(([intent, _]) => intent);
      
      if (activeIntents.length > 0) {
        prompt += `\n\nThe user seems interested in: ${activeIntents.join(', ')}`;
      }
    }

    prompt += "\n\nRespond naturally and conversationally:";
    return prompt;
  }

  // Enhanced question reformulation
  async reformulateQuestion(userQuestion) {
    if (!this.isAIAvailable() || !this.manageRateLimit()) {
      return this.fallbackReformulate(userQuestion);
    }

    try {
      const response = await this.callWithRetry(() =>
        this.client.chat.completions.create({
          model: "gpt-4o-mini",
          messages: [
            {
              role: "system",
              content: "Fix spelling and grammar errors in customer questions. Keep the natural conversational tone. Preserve all important details like product names, countries, etc. No quotes in response."
            },
            {
              role: "user",
              content: userQuestion
            }
          ],
          max_tokens: 100,
          temperature: 0.1
        })
      );

      const cleaned = response.choices[0].message.content.trim().replace(/^["']|["']$/g, '');
      console.log(`✨ AI Reformulated: "${userQuestion}" → "${cleaned}"`);
      return cleaned;

    } catch (error) {
      console.warn('AI reformulation failed, using fallback:', error.message);
      this.handleAPIError(error);
      return this.fallbackReformulate(userQuestion);
    }
  }

  // Enhanced fallback reformulation
  fallbackReformulate(userQuestion) {
    const cleaned = userQuestion
      .replace(/\bu\b/gi, 'you')
      .replace(/\bur\b/gi, 'your')
      .replace(/\br\b/gi, 'are')
      .replace(/\bpls\b/gi, 'please')
      .replace(/\bthx\b/gi, 'thanks')
      .replace(/\bw\/\b/gi, 'with')
      .replace(/\?{2,}/g, '?')
      .replace(/\s{2,}/g, ' ')
      .trim();
    
    console.log(`🔧 Fallback reformulated: "${userQuestion}" → "${cleaned}"`);
    return cleaned;
  }

  // Generate embeddings
  async generateEmbedding(text) {
    if (!this.isAIAvailable() || !this.manageRateLimit()) {
      console.warn('Skipping embedding - AI not available or rate limited');
      return null;
    }

    try {
      await this.rateLimitWait();
      
      const response = await this.callWithRetry(() =>
        this.client.embeddings.create({
          model: "text-embedding-3-small",
          input: text
        })
      );

      return response.data[0].embedding;

    } catch (error) {
      this.handleAPIError(error);
      return null;
    }
  }

  // Get conversational fallback responses
  getConversationalFallback(question) {
    const questionLower = question.toLowerCase();
    
    // Greeting responses
    if (/^(hi|hello|hey)/i.test(question)) {
      const greetings = [
        "Hello! I'm Alex, your AI assistant. I'm here to help with any questions about suspension parts, shipping, or just to chat! How can I help you today?",
        "Hi there! Great to meet you! I'm Alex, and I specialize in helping with suspension parts and automotive questions. I can also fetch live information like weather, currency rates, and stock levels. What can I do for you?",
        "Hey! Welcome! I'm Alex, your dynamic AI assistant. I can help with suspension parts, check live data, and have great conversations. What's on your mind?"
      ];
      return greetings[Math.floor(Math.random() * greetings.length)];
    }
    
    // How are you responses
    if (/how are you/i.test(question)) {
      const responses = [
        "I'm doing fantastic! I'm always excited to help people find the perfect suspension parts and I can even check live data like weather and stock levels. How are you doing today?",
        "I'm wonderful, thanks! I've been busy helping customers with suspension questions and fetching real-time information. How about you? Working on any interesting car projects?",
        "I'm great! I love being able to help with both technical suspension questions and casual conversations. Plus, I can check live shipping rates and weather data. How's your day going?"
      ];
      return responses[Math.floor(Math.random() * responses.length)];
    }
    
    // Name/identity questions
    if (/what.*your name|who are you/i.test(question)) {
      return "I'm Alex, your dynamic AI customer support assistant! I specialize in suspension parts, automotive components, and I can fetch live information like weather, currency rates, stock levels, and shipping costs. I love cars and helping people improve their ride quality! What's your name?";
    }
    
    // Thank you responses
    if (/thank you|thanks/i.test(question)) {
      const responses = [
        "You're very welcome! I'm always happy to help. I can assist with suspension parts, check live data, or just chat. Is there anything else you'd like to know?",
        "My pleasure! That's what I'm here for. Whether you need suspension info, live stock checks, or just want to talk cars, I'm here for you!",
        "You're so welcome! I really enjoy helping out with both technical questions and friendly conversations. What else can I help you with?"
      ];
      return responses[Math.floor(Math.random() * responses.length)];
    }
    
    // Goodbye responses
    if (/bye|goodbye|see you/i.test(question)) {
      const responses = [
        "Goodbye! It was great chatting with you. Feel free to come back anytime if you have questions about suspension parts, need live data checks, or just want to talk!",
        "See you later! Thanks for the great conversation. Remember, I can help with suspension components, live information, or just friendly chat anytime!",
        "Take care! I enjoyed our chat. Don't hesitate to reach out if you need suspension help, live data, or just want to chat about cars!"
      ];
      return responses[Math.floor(Math.random() * responses.length)];
    }
    
    // What can you do questions
    if (/what can you do|can you help/i.test(question)) {
      return "I can help you with lots of things! I'm an expert on suspension parts (shocks, struts, springs, coilovers), and I can fetch live information like weather conditions, currency exchange rates, stock levels, and shipping costs. I also love having conversations about cars, automotive projects, or really anything you'd like to chat about! What interests you?";
    }
    
    // General conversation
    return "That's an interesting question! I'm always happy to chat and help however I can. I specialize in suspension parts and automotive topics, plus I can check live data when needed. Is there something specific you'd like to talk about or explore together?";
  }

  // Conversation history management
  addToConversationHistory(message, role) {
    this.conversationHistory.push({
      role,
      content: message,
      timestamp: Date.now()
    });
    
    // Keep only last 20 messages to manage memory
    if (this.conversationHistory.length > 20) {
      this.conversationHistory = this.conversationHistory.slice(-20);
    }
  }

  getRecentConversationHistory(count = 5) {
    return this.conversationHistory
      .slice(-count * 2) // Get recent user/assistant pairs
      .map(msg => ({
        role: msg.role,
        content: msg.content
      }));
  }

  clearConversationHistory() {
    this.conversationHistory = [];
    console.log('🗑️ Conversation history cleared');
  }

  // Handle API errors
  handleAPIError(error) {
    if (error.status === 429 || error.message.includes('rate limit') || error.message.includes('quota')) {
      console.warn('🚫 Rate limit/quota exceeded - switching to fallback mode');
      this.rateLimitHit = true;
      this.lastRateLimitTime = Date.now();
      sessionStorage.setItem('openai_rate_limit', 'true');
    } else {
      console.error('API Error:', error.message);
    }
  }

  // Skip embedding initialization to avoid rate limits
  async initializeFaqEmbeddings(faqDatabase) {
    console.log('⚠️ Skipping embedding initialization to avoid rate limits');
    console.log('ℹ️ Using dynamic AI with enhanced keyword matching for optimal performance');
    return { 
      success: true, 
      message: 'Dynamic AI ready - using keyword matching + live data',
      skipReason: 'optimized_for_dynamic_responses'
    };
  }

  // API call with retry logic
  async callWithRetry(apiCall) {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        return await apiCall();
      } catch (error) {
        if (error.status === 429 || error.message.includes('rate limit')) {
          this.handleAPIError(error);
          throw error;
        }
        
        if (attempt === this.maxRetries) {
          throw error;
        }
        
        const delay = Math.pow(2, attempt) * 1000;
        console.warn(`API call failed (attempt ${attempt}), retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  async rateLimitWait() {
    return new Promise(resolve => setTimeout(resolve, this.rateLimitDelay));
  }

  // Enhanced status with dynamic capabilities
  getStatus() {
    return {
      available: this.isAvailable,
      hasClient: !!this.client,
      rateLimitHit: this.rateLimitHit,
      rateLimitCooldown: this.rateLimitHit ? Math.max(0, 300000 - (Date.now() - this.lastRateLimitTime)) : 0,
      requestCount: this.requestCount,
      conversationLength: this.conversationHistory.length,
      personality: this.personality,
      layers: {
        layer1: 'FAQ + General Knowledge',
        layer2: 'External API Integration',
        layer3: 'Advanced Reasoning + Empathy',
        layer4: 'RAG+ (Retrieval-Augmented Generation)'
      },
      rateLimitDelay: this.rateLimitDelay,
      maxRetries: this.maxRetries
    };
  }

  resetRateLimit() {
    this.rateLimitHit = false;
    this.requestCount = 0;
    this.lastRateLimitTime = 0;
    sessionStorage.removeItem('openai_rate_limit');
    console.log('✅ Rate limit manually reset');
  }
}

export const aiService = new AIService();
export default aiService;