import faqData from '../data/faq.json';

class FaqDatabase {
  constructor() {
    this.faqs = faqData.map(faq => ({ ...faq, embedding: null }));
    this.initialized = false;
    this.dynamicData = new Map(); // For caching external API data
    this.lastUpdated = new Map(); // Track when external data was fetched
  }

  // Get all FAQs
  getAllFaqs() {
    return this.faqs;
  }

  // Get FAQ by ID
  getFaqById(id) {
    return this.faqs.find(faq => faq.id === id);
  }

  // Get FAQs by category
  getFaqsByCategory(category) {
    return this.faqs.filter(faq => faq.category === category);
  }

  // Enhanced search with confidence scoring
  findBestMatch(query, queryEmbedding = null, options = {}) {
    const {
      threshold = 0.3,
      includePartialMatches = true,
      boostRecentData = true
    } = options;

    // First try exact/high-confidence matches
    const exactMatch = this.findExactMatch(query);
    if (exactMatch && exactMatch.score >= 0.8) {
      return exactMatch;
    }

    // Try semantic matching if available
    if (queryEmbedding) {
      const semanticMatch = this.findBySemanticMatch(queryEmbedding, { threshold: 0.7 });
      if (semanticMatch.faq) {
        return semanticMatch;
      }
    }

    // Enhanced keyword matching
    const keywordMatch = this.findByKeywordMatch(query, { threshold });
    if (keywordMatch.faq) {
      return keywordMatch;
    }

    // Intent-based fallback
    const intentMatch = this.findByIntent(query);
    return intentMatch;
  }

  // Find exact matches with high confidence
  findExactMatch(query) {
    const queryLower = query.toLowerCase();
    let bestMatch = null;
    let bestScore = 0;

    this.faqs.forEach(faq => {
      // Check for exact question matches
      const faqQuestion = faq.question.toLowerCase();
      if (faqQuestion === queryLower) {
        bestMatch = faq;
        bestScore = 1.0;
        return;
      }

      // Check for high-overlap matches
      const queryWords = this.tokenizeQuery(queryLower);
      const faqWords = this.tokenizeQuery(faqQuestion);
      
      const overlap = queryWords.filter(word => faqWords.includes(word)).length;
      const score = overlap / Math.max(queryWords.length, faqWords.length);
      
      if (score > bestScore && score >= 0.8) {
        bestScore = score;
        bestMatch = faq;
      }
    });

    return bestMatch ? { faq: bestMatch, score: bestScore, method: 'exact_match' } : null;
  }

  // Enhanced keyword matching with fuzzy logic
  findByKeywordMatch(query, options = {}) {
    const { threshold = 0.3 } = options;
    const queryWords = this.tokenizeQuery(query.toLowerCase());
    let bestMatch = null;
    let bestScore = 0;

    this.faqs.forEach(faq => {
      let score = 0;
      const faqKeywords = faq.keywords.map(k => k.toLowerCase());
      const faqQuestionWords = this.tokenizeQuery(faq.question.toLowerCase());
      
      // Direct keyword matches (high weight)
      queryWords.forEach(word => {
        if (faqKeywords.includes(word)) {
          score += 3;
        } else if (faqKeywords.some(keyword => keyword.includes(word) || word.includes(keyword))) {
          score += 2;
        } else if (faqQuestionWords.some(faqWord => faqWord.includes(word) || word.includes(faqWord))) {
          score += 1;
        }
      });

      // Pattern bonuses
      score += this.calculatePatternBonus(query.toLowerCase(), faq);

      // Category relevance bonus
      const detectedCategory = this.detectCategory(query);
      if (detectedCategory === faq.category) {
        score += 2;
      }

      // Priority bonus
      if (faq.priority === 'high') {
        score += 1;
      }

      // Normalize score
      const normalizedScore = score / Math.max(queryWords.length * 3, 1);
      
      if (normalizedScore > bestScore && normalizedScore >= threshold) {
        bestScore = normalizedScore;
        bestMatch = faq;
      }
    });

    return bestMatch ? { faq: bestMatch, score: bestScore, method: 'keyword_match' } : { faq: null, score: 0, method: 'keyword_match' };
  }

  // Semantic matching using embeddings
  findBySemanticMatch(queryEmbedding, options = {}) {
    const { threshold = 0.75 } = options;
    
    if (!queryEmbedding) {
      return { faq: null, score: 0, method: 'semantic_match' };
    }

    let bestMatch = null;
    let bestScore = 0;

    this.faqs.forEach(faq => {
      if (faq.embedding) {
        const similarity = this.calculateCosineSimilarity(queryEmbedding, faq.embedding);
        
        if (similarity > bestScore && similarity >= threshold) {
          bestScore = similarity;
          bestMatch = faq;
        }
      }
    });

    return bestMatch ? { faq: bestMatch, score: bestScore, method: 'semantic_match' } : { faq: null, score: 0, method: 'semantic_match' };
  }

  // Intent-based matching for better fallbacks
  findByIntent(query) {
    const intents = this.analyzeIntent(query);
    const queryLower = query.toLowerCase();

    // Shipping intent with country detection
    if (intents.shipping) {
      const country = this.detectCountry(queryLower);
      if (country === 'turkey') {
        const turkeyFaq = this.faqs.find(faq => faq.keywords.includes('turkey'));
        if (turkeyFaq) {
          return { faq: turkeyFaq, score: 0.7, method: 'intent_country_shipping' };
        }
      }
      
      const shippingFaq = this.faqs.find(faq => faq.category === 'shipping' && faq.priority === 'high');
      if (shippingFaq) {
        return { faq: shippingFaq, score: 0.6, method: 'intent_shipping' };
      }
    }

    // Product intent
    if (intents.products) {
      const productFaq = this.faqs.find(faq => faq.category === 'products');
      if (productFaq) {
        return { faq: productFaq, score: 0.6, method: 'intent_products' };
      }
    }

    // Policy intent
    if (intents.policy) {
      const policyFaq = this.faqs.find(faq => faq.category === 'policy');
      if (policyFaq) {
        return { faq: policyFaq, score: 0.6, method: 'intent_policy' };
      }
    }

    return { faq: null, score: 0, method: 'no_intent_match' };
  }

  // Store dynamic external data
  storeDynamicData(key, data, ttl = 300000) { // 5 minutes default TTL
    this.dynamicData.set(key, data);
    this.lastUpdated.set(key, Date.now() + ttl);
  }

  // Get dynamic external data
  getDynamicData(key) {
    const expiry = this.lastUpdated.get(key);
    if (expiry && Date.now() < expiry) {
      return this.dynamicData.get(key);
    }
    
    // Clean up expired data
    this.dynamicData.delete(key);
    this.lastUpdated.delete(key);
    return null;
  }

  // Helper methods
  tokenizeQuery(text) {
    return text.toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(word => word.length > 2)
      .filter(word => !this.stopWords.has(word));
  }

  calculatePatternBonus(query, faq) {
    let bonus = 0;
    
    // Country-specific patterns
    if (/\b(turkey|turkish)\b/i.test(query) && faq.keywords.includes('turkey')) {
      bonus += 3;
    }
    
    // Shipping patterns
    if (/\b(ship|send|deliver)\s+(to|in)\s+\w+/i.test(query) && faq.category === 'shipping') {
      bonus += 2;
    }
    
    // Cost/price patterns
    if (/\b(cost|price|expensive|cheap|fee|money|pay)\b/i.test(query) && faq.subcategory === 'costs') {
      bonus += 2;
    }
    
    // Time patterns
    if (/\b(how\s+long|duration|time|fast|quick|when)\b/i.test(query) && faq.subcategory === 'delivery-time') {
      bonus += 2;
    }
    
    // Warranty/guarantee patterns
    if (/\b(warranty|guarantee|return|refund)\b/i.test(query) && faq.category === 'policy') {
      bonus += 2;
    }
    
    return bonus;
  }

  detectCountry(query) {
    const countries = {
      'turkey': /\b(turkey|turkish|türkiye)\b/i,
      'germany': /\b(germany|german|deutschland)\b/i,
      'usa': /\b(usa|america|united\s+states|us)\b/i,
      'canada': /\b(canada|canadian)\b/i,
      'uk': /\b(uk|united\s+kingdom|britain|england)\b/i,
      'australia': /\b(australia|australian|aussie)\b/i,
      'france': /\b(france|french)\b/i,
      'italy': /\b(italy|italian)\b/i,
      'spain': /\b(spain|spanish)\b/i,
      'japan': /\b(japan|japanese)\b/i
    };

    for (const [country, pattern] of Object.entries(countries)) {
      if (pattern.test(query)) return country;
    }
    
    return null;
  }

  detectCategory(query) {
    const categoryPatterns = {
      shipping: /\b(ship|send|deliver|mail|post|transport|export|abroad|international)\b/i,
      products: /\b(part|component|suspension|shock|strut|spring|product|catalog|available|stock)\b/i,
      policy: /\b(return|refund|policy|warranty|exchange|guarantee|terms)\b/i,
      support: /\b(install|help|guide|support|instruction|tutorial|service)\b/i,
      pricing: /\b(cost|price|expensive|cheap|fee|rate|charge|money|pay)\b/i
    };

    for (const [category, pattern] of Object.entries(categoryPatterns)) {
      if (pattern.test(query)) return category;
    }
    
    return null;
  }

  analyzeIntent(query) {
    const queryLower = query.toLowerCase();
    
    return {
      shipping: /\b(ship|send|deliver|mail|post|transport|export|abroad|international|country)\b/i.test(queryLower),
      products: /\b(part|component|suspension|shock|strut|spring|coilover|available|have|sell|offer|catalog|stock)\b/i.test(queryLower),
      policy: /\b(return|refund|policy|warranty|exchange|money\s*back|guarantee|terms)\b/i.test(queryLower),
      support: /\b(help|install|guide|instruction|how\s*to|support|service|tutorial)\b/i.test(queryLower),
      pricing: /\b(cost|price|expensive|cheap|fee|rate|charge|money|pay|currency)\b/i.test(queryLower),
      timing: /\b(how\s+long|duration|time|fast|quick|when|delivery|speed)\b/i.test(queryLower),
      stock: /\b(stock|inventory|available|in\s*stock|out\s*of\s*stock)\b/i.test(queryLower),
      weather: /\b(weather|rain|snow|storm|climate|temperature)\b/i.test(queryLower)
    };
  }

  calculateCosineSimilarity(vecA, vecB) {
    if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
    
    let dotProduct = 0, normA = 0, normB = 0;
    
    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }
    
    return normA && normB ? dotProduct / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
  }

  get stopWords() {
    return new Set([
      'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
      'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did',
      'will', 'would', 'could', 'should', 'you', 'your', 'i', 'me', 'my', 'we', 'us', 'our'
    ]);
  }

  // Update FAQ embedding
  updateFaqEmbedding(faqId, embedding) {
    const faq = this.getFaqById(faqId);
    if (faq) {
      faq.embedding = embedding;
      return true;
    }
    return false;
  }

  // Get FAQs that need embeddings
  getFaqsNeedingEmbeddings() {
    return this.faqs.filter(faq => !faq.embedding);
  }

  // Add new FAQ dynamically
  addFaq(faqData) {
    const newId = Math.max(...this.faqs.map(f => f.id)) + 1;
    const newFaq = {
      id: newId,
      embedding: null,
      ...faqData
    };
    this.faqs.push(newFaq);
    return newFaq;
  }

  // Statistics
  getStatistics() {
    const stats = {
      totalFaqs: this.faqs.length,
      byCategory: {},
      byPriority: {},
      withEmbeddings: this.faqs.filter(f => f.embedding).length,
      withoutEmbeddings: this.faqs.filter(f => !f.embedding).length,
      dynamicDataEntries: this.dynamicData.size
    };

    this.faqs.forEach(faq => {
      stats.byCategory[faq.category] = (stats.byCategory[faq.category] || 0) + 1;
      stats.byPriority[faq.priority] = (stats.byPriority[faq.priority] || 0) + 1;
    });

    return stats;
  }
}

// Export singleton instance
export const faqDatabase = new FaqDatabase();
export default faqDatabase;