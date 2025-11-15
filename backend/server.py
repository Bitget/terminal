from fastapi import FastAPI, APIRouter, WebSocket, WebSocketDisconnect
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List
import uuid
from datetime import datetime, timezone
import random
import asyncio
import json

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Global base price for coffee
BASE_PRICE = 401.50
BASE_USD_BRL = 5.65

# Models
class CoffeePrice(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    price: float
    change: float
    change_percent: float
    high: float
    low: float
    volume: int
    open_price: float
    close_price: float

class USDRate(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    rate: float
    change: float
    change_percent: float
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class OrderBookEntry(BaseModel):
    price: float
    volume: int
    total: float

class MarketStats(BaseModel):
    current_price: float
    change: float
    change_percent: float
    high_24h: float
    low_24h: float
    volume_24h: int
    last_update: datetime
    usd_brl: float
    usd_change: float
    usd_change_percent: float

# Helper function to generate realistic price movement
def generate_price_data(base_price: float = BASE_PRICE):
    # Add random fluctuation (-0.5% to +0.5%)
    fluctuation = random.uniform(-0.005, 0.005)
    new_price = base_price * (1 + fluctuation)
    
    change = new_price - base_price
    change_percent = (change / base_price) * 100
    
    high = new_price * random.uniform(1.001, 1.008)
    low = new_price * random.uniform(0.992, 0.999)
    open_price = base_price * random.uniform(0.998, 1.002)
    close_price = new_price
    volume = random.randint(5000, 15000)
    
    return CoffeePrice(
        price=round(new_price, 2),
        change=round(change, 2),
        change_percent=round(change_percent, 2),
        high=round(high, 2),
        low=round(low, 2),
        volume=volume,
        open_price=round(open_price, 2),
        close_price=round(close_price, 2)
    )

# Generate USD/BRL rate
def generate_usd_rate(base_rate: float = BASE_USD_BRL):
    fluctuation = random.uniform(-0.003, 0.003)
    new_rate = base_rate * (1 + fluctuation)
    change = new_rate - base_rate
    change_percent = (change / base_rate) * 100
    
    return USDRate(
        rate=round(new_rate, 4),
        change=round(change, 4),
        change_percent=round(change_percent, 2)
    )

# Generate order book data
def generate_order_book(base_price: float):
    bids = []
    asks = []
    
    for i in range(10):
        bid_price = base_price - (i + 1) * random.uniform(0.05, 0.15)
        bid_volume = random.randint(100, 500)
        bids.append(OrderBookEntry(
            price=round(bid_price, 2),
            volume=bid_volume,
            total=round(bid_price * bid_volume, 2)
        ))
        
        ask_price = base_price + (i + 1) * random.uniform(0.05, 0.15)
        ask_volume = random.randint(100, 500)
        asks.append(OrderBookEntry(
            price=round(ask_price, 2),
            volume=ask_volume,
            total=round(ask_price * ask_volume, 2)
        ))
    
    return {"bids": bids, "asks": asks}

# API Routes
@api_router.get("/")
async def root():
    return {"message": "Coffee Trading Terminal API"}

@api_router.get("/market/current", response_model=CoffeePrice)
async def get_current_price():
    return generate_price_data()

@api_router.get("/market/usd")
async def get_usd_rate():
    return generate_usd_rate()

@api_router.get("/market/stats", response_model=MarketStats)
async def get_market_stats():
    current_data = generate_price_data()
    usd_data = generate_usd_rate()
    return MarketStats(
        current_price=current_data.price,
        change=current_data.change,
        change_percent=current_data.change_percent,
        high_24h=current_data.high,
        low_24h=current_data.low,
        volume_24h=current_data.volume * 24,
        last_update=current_data.timestamp,
        usd_brl=usd_data.rate,
        usd_change=usd_data.change,
        usd_change_percent=usd_data.change_percent
    )

@api_router.get("/market/orderbook")
async def get_order_book():
    current_data = generate_price_data()
    return generate_order_book(current_data.price)

@api_router.get("/market/history")
async def get_price_history():
    # Generate 100 historical data points
    history = []
    base = BASE_PRICE
    for i in range(100):
        # Create gradual price movement
        change = random.uniform(-0.003, 0.003)
        base = base * (1 + change)
        
        timestamp = datetime.now(timezone.utc).timestamp() - (100 - i) * 300  # 5-minute intervals
        history.append({
            "timestamp": int(timestamp * 1000),  # milliseconds
            "open": round(base * random.uniform(0.998, 1.002), 2),
            "high": round(base * random.uniform(1.001, 1.008), 2),
            "low": round(base * random.uniform(0.992, 0.999), 2),
            "close": round(base, 2),
            "volume": random.randint(5000, 15000)
        })
    
    return history

# WebSocket for real-time updates
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)

    async def broadcast(self, message: str):
        for connection in self.active_connections:
            try:
                await connection.send_text(message)
            except:
                pass

manager = ConnectionManager()

@app.websocket("/ws/market")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            # Send price updates every 2 seconds
            price_data = generate_price_data()
            usd_data = generate_usd_rate()
            await websocket.send_text(json.dumps({
                "type": "price_update",
                "data": price_data.model_dump(mode='json'),
                "usd": usd_data.model_dump(mode='json')
            }, default=str))
            await asyncio.sleep(2)
    except WebSocketDisconnect:
        manager.disconnect(websocket)

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()