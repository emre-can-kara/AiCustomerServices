class ExternalApiService {
  constructor() {
    this.weatherApiKey = import.meta.env.VITE_WEATHER_API_KEY;
    this.currencyApiKey = import.meta.env.VITE_CURRENCY_API_KEY;
    this.productApiUrl = import.meta.env.VITE_PRODUCT_API_URL;
    this.cache = new Map();
    this.cacheTTL = 300000; // 5 minutes
  }

  // Generic cache management
  getCachedData(key) {
    const cached = this.cache.get(key);
    if (cached && Date.now() < cached.expiry) {
      return cached.data;
    }
    this.cache.delete(key);
    return null;
  }

  setCachedData(key, data, ttl = this.cacheTTL) {
    this.cache.set(key, {
      data,
      expiry: Date.now() + ttl
    });
  }

  // Weather API integration
  async getWeatherData(location = 'default') {
    const cacheKey = `weather_${location}`;
    const cached = this.getCachedData(cacheKey);
    if (cached) return cached;

    try {
      // Simulated weather API call (replace with real API)
      const weatherData = await this.simulateWeatherAPI(location);
      this.setCachedData(cacheKey, weatherData);
      return weatherData;
    } catch (error) {
      console.error('Weather API error:', error);
      return null;
    }
  }

  // Currency conversion API
  async getCurrencyData(fromCurrency = 'USD', toCurrency = 'EUR') {
    const cacheKey = `currency_${fromCurrency}_${toCurrency}`;
    const cached = this.getCachedData(cacheKey);
    if (cached) return cached;

    try {
      // Simulated currency API call (replace with real API)
      const currencyData = await this.simulateCurrencyAPI(fromCurrency, toCurrency);
      this.setCachedData(cacheKey, currencyData);
      return currencyData;
    } catch (error) {
      console.error('Currency API error:', error);
      return null;
    }
  }

  // Product/Stock API
  async getProductData(productId) {
    const cacheKey = `product_${productId}`;
    const cached = this.getCachedData(cacheKey);
    if (cached) return cached;

    try {
      // Simulated product API call (replace with real API)
      const productData = await this.simulateProductAPI(productId);
      this.setCachedData(cacheKey, productData, 60000); // 1 minute cache for stock data
      return productData;
    } catch (error) {
      console.error('Product API error:', error);
      return null;
    }
  }

  // Shipping rate API
  async getShippingRates(destination, weight = 1) {
    const cacheKey = `shipping_${destination}_${weight}`;
    const cached = this.getCachedData(cacheKey);
    if (cached) return cached;

    try {
      const shippingData = await this.simulateShippingAPI(destination, weight);
      this.setCachedData(cacheKey, shippingData);
      return shippingData;
    } catch (error) {
      console.error('Shipping API error:', error);
      return null;
    }
  }

  // Simulated API calls (replace with real implementations)
  async simulateWeatherAPI(location) {
    await new Promise(resolve => setTimeout(resolve, 500)); // Simulate API delay
    
    const weatherConditions = ['sunny', 'rainy', 'cloudy', 'snowy', 'stormy'];
    const condition = weatherConditions[Math.floor(Math.random() * weatherConditions.length)];
    
    return {
      location: location || 'Unknown',
      condition,
      temperature: Math.floor(Math.random() * 30) + 5, // 5-35°C
      humidity: Math.floor(Math.random() * 100),
      windSpeed: Math.floor(Math.random() * 20),
      description: this.getWeatherDescription(condition),
      deliveryImpact: this.assessDeliveryImpact(condition)
    };
  }

  async simulateCurrencyAPI(from, to) {
    await new Promise(resolve => setTimeout(resolve, 300));
    
    // Simulated exchange rates
    const rates = {
      'USD_EUR': 0.85,
      'USD_GBP': 0.73,
      'USD_TRY': 27.5,
      'EUR_USD': 1.18,
      'EUR_GBP': 0.86,
      'EUR_TRY': 32.4,
      'GBP_USD': 1.37,
      'GBP_EUR': 1.16,
      'TRY_USD': 0.036
    };
    
    const rateKey = `${from}_${to}`;
    const baseRate = rates[rateKey] || 1;
    const fluctuation = 1 + (Math.random() - 0.5) * 0.02; // ±1% fluctuation
    
    return {
      from,
      to,
      rate: baseRate * fluctuation,
      lastUpdated: new Date().toISOString(),
      source: 'SimulatedAPI'
    };
  }

  async simulateProductAPI(productId) {
    await new Promise(resolve => setTimeout(resolve, 400));
    
    const products = {
      'shock_001': { name: 'Premium Shock Absorber', stock: 25, price: 299.99 },
      'strut_002': { name: 'Performance Strut', stock: 0, price: 449.99 },
      'spring_003': { name: 'Lowering Springs', stock: 15, price: 199.99 },
      'coilover_004': { name: 'Adjustable Coilovers', stock: 8, price: 899.99 }
    };
    
    const product = products[productId] || {
      name: 'Unknown Product',
      stock: Math.floor(Math.random() * 20),
      price: Math.floor(Math.random() * 500) + 100
    };
    
    return {
      productId,
      ...product,
      inStock: product.stock > 0,
      stockStatus: product.stock > 10 ? 'in_stock' : product.stock > 0 ? 'low_stock' : 'out_of_stock',
      lastUpdated: new Date().toISOString()
    };
  }

  async simulateShippingAPI(destination, weight) {
    await new Promise(resolve => setTimeout(resolve, 350));
    
    const baseCosts = {
      'turkey': 35,
      'germany': 25,
      'usa': 20,
      'canada': 30,
      'uk': 28,
      'australia': 45,
      'france': 25,
      'italy': 30
    };
    
    const baseCost = baseCosts[destination.toLowerCase()] || 40;
    const weightCost = weight > 5 ? (weight - 5) * 5 : 0;
    const total = baseCost + weightCost;
    
    return {
      destination,
      weight,
      baseCost,
      weightCost,
      totalCost: total,
      currency: 'USD',
      estimatedDays: Math.floor(Math.random() * 10) + 5,
      trackingAvailable: true,
      lastUpdated: new Date().toISOString()
    };
  }

  // Helper methods
  getWeatherDescription(condition) {
    const descriptions = {
      'sunny': 'Clear skies, perfect for deliveries',
      'rainy': 'Light rain, minimal delivery delays expected',
      'cloudy': 'Overcast conditions, normal delivery schedule',
      'snowy': 'Snow conditions may cause delivery delays',
      'stormy': 'Severe weather may significantly impact deliveries'
    };
    return descriptions[condition] || 'Weather conditions unknown';
  }

  assessDeliveryImpact(condition) {
    const impacts = {
      'sunny': 'none',
      'rainy': 'minimal',
      'cloudy': 'none',
      'snowy': 'moderate',
      'stormy': 'high'
    };
    return impacts[condition] || 'unknown';
  }

  // Determine what external data might be needed based on question
  analyzeExternalDataNeeds(question) {
    const questionLower = question.toLowerCase();
    const needs = {
      weather: /\b(weather|rain|snow|storm|climate|delivery.*affected)\b/i.test(questionLower),
      currency: /\b(currency|exchange|usd|eur|gbp|try|convert|price.*in)\b/i.test(questionLower),
      stock: /\b(stock|inventory|available|in.*stock|out.*of.*stock)\b/i.test(questionLower),
      shipping: /\b(shipping.*cost|delivery.*price|how.*much.*ship)\b/i.test(questionLower),
      product: /\b(product|item|part.*price|cost.*of)\b/i.test(questionLower)
    };

    return needs;
  }

  // Get all relevant external data based on question analysis
  async fetchRelevantData(question, context = {}) {
    const needs = this.analyzeExternalDataNeeds(question);
    const data = {};

    try {
      // Fetch weather data if needed
      if (needs.weather) {
        const location = context.detectedCountry || 'default';
        data.weather = await this.getWeatherData(location);
      }

      // Fetch currency data if needed
      if (needs.currency) {
        // Extract currencies from question or use defaults
        const currencies = this.extractCurrencies(question);
        data.currency = await this.getCurrencyData(currencies.from, currencies.to);
      }

      // Fetch stock data if needed
      if (needs.stock || needs.product) {
        const productId = this.extractProductId(question) || 'shock_001'; // Default product
        data.product = await this.getProductData(productId);
      }

      // Fetch shipping data if needed
      if (needs.shipping) {
        const destination = context.detectedCountry || 'usa';
        data.shipping = await this.getShippingRates(destination, 2); // Default 2kg
      }

      return data;
    } catch (error) {
      console.error('Error fetching external data:', error);
      return {};
    }
  }

  // Extract currencies mentioned in question
  extractCurrencies(question) {
    const currencyMap = {
      'usd': 'USD', 'dollar': 'USD', 'dollars': 'USD',
      'eur': 'EUR', 'euro': 'EUR', 'euros': 'EUR',
      'gbp': 'GBP', 'pound': 'GBP', 'pounds': 'GBP',
      'try': 'TRY', 'lira': 'TRY', 'turkish': 'TRY'
    };

    const questionLower = question.toLowerCase();
    const foundCurrencies = [];

    Object.keys(currencyMap).forEach(key => {
      if (questionLower.includes(key)) {
        foundCurrencies.push(currencyMap[key]);
      }
    });

    return {
      from: foundCurrencies[0] || 'USD',
      to: foundCurrencies[1] || 'EUR'
    };
  }

  // Extract product ID from question (simplified)
  extractProductId(question) {
    const productMap = {
      'shock': 'shock_001',
      'strut': 'strut_002',
      'spring': 'spring_003',
      'coilover': 'coilover_004'
    };

    const questionLower = question.toLowerCase();
    
    for (const [keyword, productId] of Object.entries(productMap)) {
      if (questionLower.includes(keyword)) {
        return productId;
      }
    }

    return null;
  }

  // Clear cache
  clearCache() {
    this.cache.clear();
    console.log('External API cache cleared');
  }

  // Get cache statistics
  getCacheStats() {
    return {
      entries: this.cache.size,
      keys: Array.from(this.cache.keys())
    };
  }
}

// Export singleton instance
export const externalApiService = new ExternalApiService();
export default externalApiService;