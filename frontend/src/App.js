import { useEffect, useState, useRef } from "react";
import "@/App.css";
import axios from "axios";
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { TrendingUp, TrendingDown, Activity, BarChart3, DollarSign, Menu, X } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

function App() {
  const [currentPrice, setCurrentPrice] = useState(null);
  const [priceHistory, setPriceHistory] = useState([]);
  const [orderBook, setOrderBook] = useState({ bids: [], asks: [] });
  const [marketStats, setMarketStats] = useState(null);
  const [usdRate, setUsdRate] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const wsRef = useRef(null);

  // Fetch initial data
  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const [statsRes, historyRes, orderBookRes, usdRes] = await Promise.all([
          axios.get(`${API}/market/stats`),
          axios.get(`${API}/market/history`),
          axios.get(`${API}/market/orderbook`),
          axios.get(`${API}/market/usd`)
        ]);

        setMarketStats(statsRes.data);
        setPriceHistory(historyRes.data);
        setOrderBook(orderBookRes.data);
        setCurrentPrice(statsRes.data.current_price);
        setUsdRate(usdRes.data);
      } catch (error) {
        console.error('Error fetching initial data:', error);
      }
    };

    fetchInitialData();
  }, []);

  // WebSocket connection for real-time updates
  useEffect(() => {
    const wsUrl = `${BACKEND_URL.replace('https', 'wss').replace('http', 'ws')}/ws/market`;
    
    const connectWebSocket = () => {
      wsRef.current = new WebSocket(wsUrl);

      wsRef.current.onopen = () => {
        setIsConnected(true);
        console.log('WebSocket connected');
      };

      wsRef.current.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type === 'price_update') {
          const data = message.data;
          const usdData = message.usd;
          
          setCurrentPrice(data.price);
          setUsdRate(usdData);
          
          // Update market stats
          setMarketStats(prev => prev ? {
            ...prev,
            current_price: data.price,
            change: data.change,
            change_percent: data.change_percent,
            usd_brl: usdData.rate,
            usd_change: usdData.change,
            usd_change_percent: usdData.change_percent
          } : null);

          // Update price history
          setPriceHistory(prev => {
            const newHistory = [...prev];
            if (newHistory.length > 100) {
              newHistory.shift();
            }
            newHistory.push({
              timestamp: Date.now(),
              close: data.price,
              high: data.high,
              low: data.low,
              open: data.open_price,
              volume: data.volume
            });
            return newHistory;
          });
        }
      };

      wsRef.current.onerror = (error) => {
        console.error('WebSocket error:', error);
        setIsConnected(false);
      };

      wsRef.current.onclose = () => {
        setIsConnected(false);
        console.log('WebSocket disconnected');
        // Reconnect after 3 seconds
        setTimeout(connectWebSocket, 3000);
      };
    };

    connectWebSocket();

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  // Refresh order book periodically
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const res = await axios.get(`${API}/market/orderbook`);
        setOrderBook(res.data);
      } catch (error) {
        console.error('Error fetching order book:', error);
      }
    }, 5000);

    return () => clearInterval(interval);
  }, []);

  const formatPrice = (price) => {
    return price ? `$${price.toFixed(2)}` : '--';
  };

  const formatVolume = (volume) => {
    if (!volume) return '--';
    if (volume >= 1000000) return `${(volume / 1000000).toFixed(2)}M`;
    if (volume >= 1000) return `${(volume / 1000).toFixed(2)}K`;
    return volume.toString();
  };

  const isPriceUp = marketStats?.change >= 0;
  const isUsdUp = usdRate?.change >= 0;

  return (
    <div className="terminal-container" data-testid="terminal-container">
      {/* Header */}
      <div className="terminal-header" data-testid="terminal-header">
        <div className="header-left">
          <div className="logo-section">
            <Activity className="logo-icon" />
            <h1 className="terminal-title">COFFEE TERMINAL</h1>
          </div>
          <div className="market-title">
            <span className="exchange-badge">ICE NYC</span>
            <span className="contract-name">Coffee "C" Futures (KC)</span>
          </div>
        </div>
        <div className="header-right">
          <div className="usd-indicator" data-testid="usd-indicator">
            <span className="usd-label">USD/BRL</span>
            <span className="usd-rate">{usdRate ? `R$ ${usdRate.rate.toFixed(4)}` : '--'}</span>
            <span className={`usd-change ${isUsdUp ? 'positive' : 'negative'}`}>
              {usdRate ? `${isUsdUp ? '+' : ''}${usdRate.change_percent.toFixed(2)}%` : '--'}
            </span>
          </div>
          <div className="connection-status" data-testid="connection-status">
            <div className={`status-dot ${isConnected ? 'connected' : 'disconnected'}`}></div>
            <span>{isConnected ? 'LIVE' : 'RECONNECTING'}</span>
          </div>
          <button className="mobile-menu-btn" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} data-testid="mobile-menu-btn">
            {mobileMenuOpen ? <X /> : <Menu />}
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className={`terminal-content ${mobileMenuOpen ? 'mobile-menu-open' : ''}`}>
        {/* Left Panel - Price & Chart */}
        <div className="left-panel">
          {/* Current Price Display */}
          <div className="price-display" data-testid="price-display">
            <div className="price-main">
              <span className="price-value" data-testid="current-price">{formatPrice(currentPrice)}</span>
              <span className="price-unit">/lb</span>
            </div>
            <div className={`price-change ${isPriceUp ? 'positive' : 'negative'}`} data-testid="price-change">
              {isPriceUp ? <TrendingUp className="trend-icon" /> : <TrendingDown className="trend-icon" />}
              <span>{marketStats?.change >= 0 ? '+' : ''}{marketStats?.change?.toFixed(2) || '0.00'}</span>
              <span className="change-percent">({marketStats?.change_percent >= 0 ? '+' : ''}{marketStats?.change_percent?.toFixed(2) || '0.00'}%)</span>
            </div>
          </div>

          {/* Market Stats Grid */}
          <div className="stats-grid">
            <div className="stat-card" data-testid="stat-high">
              <div className="stat-label">24H HIGH</div>
              <div className="stat-value high-value">{formatPrice(marketStats?.high_24h)}</div>
            </div>
            <div className="stat-card" data-testid="stat-low">
              <div className="stat-label">24H LOW</div>
              <div className="stat-value low-value">{formatPrice(marketStats?.low_24h)}</div>
            </div>
            <div className="stat-card" data-testid="stat-volume">
              <div className="stat-label">24H VOLUME</div>
              <div className="stat-value">{formatVolume(marketStats?.volume_24h)}</div>
            </div>
            <div className="stat-card" data-testid="stat-contracts">
              <div className="stat-label">OPEN INTEREST</div>
              <div className="stat-value">{formatVolume(marketStats?.volume_24h * 2)}</div>
            </div>
          </div>

          {/* Price Chart */}
          <div className="chart-container" data-testid="chart-container">
            <div className="chart-header">
              <BarChart3 className="chart-icon" />
              <h3>PRICE CHART - 5MIN</h3>
            </div>
            <div className="chart-wrapper">
              {priceHistory.length > 0 && (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={priceHistory}>
                    <defs>
                      <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#00ff88" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#00ff88" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a1a1a" />
                    <XAxis 
                      dataKey="timestamp" 
                      stroke="#666"
                      tick={{fontSize: 11}}
                      tickFormatter={(val) => new Date(val).toLocaleTimeString('en-US', {hour: '2-digit', minute: '2-digit'})}
                    />
                    <YAxis 
                      stroke="#666"
                      tick={{fontSize: 11}}
                      domain={['auto', 'auto']}
                      tickFormatter={(val) => `$${val.toFixed(2)}`}
                    />
                    <Tooltip 
                      contentStyle={{
                        backgroundColor: '#0a0a0a',
                        border: '1px solid #00ff88',
                        borderRadius: '4px',
                        color: '#00ff88'
                      }}
                      formatter={(value) => [`$${value.toFixed(2)}`, 'Price']}
                      labelFormatter={(val) => new Date(val).toLocaleString()}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="close" 
                      stroke="#00ff88" 
                      strokeWidth={2}
                      fill="url(#priceGradient)" 
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        {/* Right Panel - Order Book */}
        <div className="right-panel">
          <div className="orderbook-container" data-testid="orderbook-container">
            <div className="orderbook-header">
              <DollarSign className="orderbook-icon" />
              <h3>ORDER BOOK</h3>
            </div>
            
            {/* Asks (Sell Orders) */}
            <div className="orderbook-section asks-section">
              <div className="orderbook-labels">
                <span>PRICE (USD)</span>
                <span>VOLUME</span>
                <span>TOTAL</span>
              </div>
              <div className="orderbook-entries">
                {orderBook.asks.slice().reverse().map((ask, idx) => (
                  <div key={`ask-${idx}`} className="orderbook-entry ask-entry" data-testid={`ask-entry-${idx}`}>
                    <span className="price ask-price">{formatPrice(ask.price)}</span>
                    <span className="volume">{ask.volume}</span>
                    <span className="total">{formatPrice(ask.total)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Spread */}
            <div className="spread-indicator" data-testid="spread-indicator">
              <div className="spread-line"></div>
              <span className="spread-text">SPREAD</span>
            </div>

            {/* Bids (Buy Orders) */}
            <div className="orderbook-section bids-section">
              <div className="orderbook-entries">
                {orderBook.bids.map((bid, idx) => (
                  <div key={`bid-${idx}`} className="orderbook-entry bid-entry" data-testid={`bid-entry-${idx}`}>
                    <span className="price bid-price">{formatPrice(bid.price)}</span>
                    <span className="volume">{bid.volume}</span>
                    <span className="total">{formatPrice(bid.total)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="terminal-footer">
        <div className="footer-info">
          <span>Market Data: Real-time</span>
          <span className="footer-separator">•</span>
          <span>Exchange: ICE Futures US</span>
          <span className="footer-separator">•</span>
          <span>Contract: Coffee "C" (KC)</span>
        </div>
        <div className="footer-time" data-testid="footer-time">
          {new Date().toLocaleString('en-US', { 
            hour: '2-digit', 
            minute: '2-digit', 
            second: '2-digit',
            hour12: false 
          })}
        </div>
      </div>
    </div>
  );
}

export default App;