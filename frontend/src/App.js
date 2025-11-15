import { useEffect, useState, useRef } from "react";
import "@/App.css";
import axios from "axios";
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceDot } from 'recharts';
import { TrendingUp, TrendingDown, Activity, BarChart3, DollarSign, Menu, X, ArrowUpCircle, ArrowDownCircle, History } from 'lucide-react';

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
  const [orders, setOrders] = useState([]);
  const [orderAmount, setOrderAmount] = useState(100);
  const [showOrderHistory, setShowOrderHistory] = useState(false);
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

  const handleBuyOrder = () => {
    if (!currentPrice || orderAmount <= 0) return;
    
    const newOrder = {
      id: Date.now(),
      type: 'BUY',
      price: currentPrice,
      amount: orderAmount,
      timestamp: Date.now(),
      status: 'EXECUTED'
    };
    
    setOrders(prev => [newOrder, ...prev]);
  };

  const handleSellOrder = () => {
    if (!currentPrice || orderAmount <= 0) return;
    
    const newOrder = {
      id: Date.now(),
      type: 'SELL',
      price: currentPrice,
      amount: orderAmount,
      timestamp: Date.now(),
      status: 'EXECUTED'
    };
    
    setOrders(prev => [newOrder, ...prev]);
  };

  const calculatePnL = () => {
    let totalPnL = 0;
    let buyPrice = 0;
    let position = 0;
    
    orders.forEach(order => {
      if (order.type === 'BUY') {
        buyPrice = order.price;
        position += order.amount;
      } else if (order.type === 'SELL' && buyPrice > 0) {
        totalPnL += (order.price - buyPrice) * order.amount;
        position -= order.amount;
      }
    });
    
    // Add unrealized PnL for open positions
    if (position > 0 && currentPrice && buyPrice > 0) {
      totalPnL += (currentPrice - buyPrice) * position;
    }
    
    return totalPnL;
  };

  const isPriceUp = marketStats?.change >= 0;
  const isUsdUp = usdRate?.change >= 0;
  const pnl = calculatePnL();
  const isPnLPositive = pnl >= 0;

  // Custom dot for orders on chart
  const CustomDot = (props) => {
    const { cx, cy, payload } = props;
    const order = orders.find(o => Math.abs(o.timestamp - payload.timestamp) < 1000);
    
    if (order) {
      return (
        <g>
          {order.type === 'BUY' ? (
            <>
              <circle cx={cx} cy={cy} r={8} fill="#00ff88" stroke="#000" strokeWidth={2} />
              <text x={cx} y={cy + 20} textAnchor="middle" fill="#00ff88" fontSize="10" fontWeight="bold">BUY</text>
            </>
          ) : (
            <>
              <circle cx={cx} cy={cy} r={8} fill="#ff3333" stroke="#000" strokeWidth={2} />
              <text x={cx} y={cy - 10} textAnchor="middle" fill="#ff3333" fontSize="10" fontWeight="bold">SELL</text>
            </>
          )}
        </g>
      );
    }
    return null;
  };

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

          {/* Trading Panel */}
          <div className="trading-panel" data-testid="trading-panel">
            <div className="trading-header">
              <h3>OPERAR</h3>
              <div className={`pnl-display ${isPnLPositive ? 'positive' : 'negative'}`} data-testid="pnl-display">
                <span className="pnl-label">P&L:</span>
                <span className="pnl-value">{isPnLPositive ? '+' : ''}{formatPrice(Math.abs(pnl))}</span>
              </div>
            </div>
            <div className="trading-controls">
              <div className="amount-input-group">
                <label>QUANTIDADE</label>
                <input 
                  type="number" 
                  value={orderAmount} 
                  onChange={(e) => setOrderAmount(Number(e.target.value))}
                  min="1"
                  className="amount-input"
                  data-testid="order-amount-input"
                />
              </div>
              <div className="order-buttons">
                <button 
                  className="order-btn buy-btn" 
                  onClick={handleBuyOrder}
                  data-testid="buy-button"
                >
                  <ArrowUpCircle className="btn-icon" />
                  <span>COMPRAR</span>
                  <span className="btn-price">{formatPrice(currentPrice)}</span>
                </button>
                <button 
                  className="order-btn sell-btn" 
                  onClick={handleSellOrder}
                  data-testid="sell-button"
                >
                  <ArrowDownCircle className="btn-icon" />
                  <span>VENDER</span>
                  <span className="btn-price">{formatPrice(currentPrice)}</span>
                </button>
              </div>
            </div>
            <button 
              className="history-toggle"
              onClick={() => setShowOrderHistory(!showOrderHistory)}
              data-testid="history-toggle"
            >
              <History className="history-icon" />
              <span>HISTÓRICO ({orders.length})</span>
            </button>
          </div>

          {/* Order History */}
          {showOrderHistory && orders.length > 0 && (
            <div className="order-history" data-testid="order-history">
              <div className="history-header">
                <h3>ORDENS EXECUTADAS</h3>
              </div>
              <div className="history-list">
                {orders.slice(0, 10).map((order) => (
                  <div key={order.id} className={`history-item ${order.type.toLowerCase()}`} data-testid={`order-${order.id}`}>
                    <div className="history-type">
                      {order.type === 'BUY' ? (
                        <ArrowUpCircle className="history-icon-small" />
                      ) : (
                        <ArrowDownCircle className="history-icon-small" />
                      )}
                      <span className="history-type-text">{order.type}</span>
                    </div>
                    <div className="history-details">
                      <span className="history-price">{formatPrice(order.price)}</span>
                      <span className="history-amount">{order.amount} lbs</span>
                    </div>
                    <div className="history-time">
                      {new Date(order.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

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
              <h3>GRÁFICO DE PREÇOS - 5MIN</h3>
              <div className="chart-legend">
                <div className="legend-item">
                  <div className="legend-dot buy"></div>
                  <span>Compra</span>
                </div>
                <div className="legend-item">
                  <div className="legend-dot sell"></div>
                  <span>Venda</span>
                </div>
              </div>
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
                      tickFormatter={(val) => new Date(val).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})}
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
                      formatter={(value) => [`$${value.toFixed(2)}`, 'Preço']}
                      labelFormatter={(val) => new Date(val).toLocaleString('pt-BR')}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="close" 
                      stroke="#00ff88" 
                      strokeWidth={2}
                      fill="url(#priceGradient)"
                      dot={<CustomDot />}
                    />
                    {orders.map((order) => {
                      const dataPoint = priceHistory.find(p => Math.abs(p.timestamp - order.timestamp) < 5000);
                      if (dataPoint) {
                        return (
                          <ReferenceDot
                            key={order.id}
                            x={dataPoint.timestamp}
                            y={order.price}
                            r={8}
                            fill={order.type === 'BUY' ? '#00ff88' : '#ff3333'}
                            stroke="#000"
                            strokeWidth={2}
                          />
                        );
                      }
                      return null;
                    })}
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
          {new Date().toLocaleString('pt-BR', { 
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