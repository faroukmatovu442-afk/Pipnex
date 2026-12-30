import type { Mt5OrderDoc } from '../types';

export function buildMql5BridgeCode(params: {
  symbol: string;
  brokerSuffix: string;
  riskPercent: number;
  maxDailyDrawdown: number;
  breakEvenAtTp1: boolean;
  magicNumber: number;
}): string {
  const effectiveSymbol = `${params.symbol}${params.brokerSuffix || ''}`;
  return `//+------------------------------------------------------------------+
//|                                          PipnexDesk_Bridge.mq5   |
//|                        Exported from Pipnex Desk Execution Hub   |
//+------------------------------------------------------------------+
#property copyright "Pipnex Desk"
#property version   "1.00"
#include <Trade/Trade.mqh>

input string InpSymbol          = "${effectiveSymbol}";
input double InpRiskPercent     = ${params.riskPercent.toFixed(2)};
input double InpMaxDailyDD      = ${params.maxDailyDrawdown.toFixed(2)};
input bool   InpBreakEvenAtTP1  = ${params.breakEvenAtTp1 ? 'true' : 'false'};
input long   InpMagicNumber     = ${params.magicNumber};
input double InpEntryPrice      = 0.0;
input double InpStopLoss        = 0.0;
input double InpTakeProfit1     = 0.0;
input double InpTakeProfit2     = 0.0;
input int    InpSide            = 1; // 1 = BUY, -1 = SELL

CTrade trade;

double CalculateLotSize(string sym, double riskPct, double entry, double sl)
{
   double balance    = AccountInfoDouble(ACCOUNT_BALANCE);
   double riskMoney  = balance * (riskPct / 100.0);
   double tickSize   = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_SIZE);
   double tickValue  = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_VALUE);
   double slDistance = MathAbs(entry - sl);
   if(slDistance <= 0 || tickSize <= 0 || tickValue <= 0) return 0.01;

   double lossPerLot = (slDistance / tickSize) * tickValue;
   double rawLots    = riskMoney / lossPerLot;
   double step       = SymbolInfoDouble(sym, SYMBOL_VOLUME_STEP);
   double minLot     = SymbolInfoDouble(sym, SYMBOL_VOLUME_MIN);
   double maxLot     = SymbolInfoDouble(sym, SYMBOL_VOLUME_MAX);
   double lots       = MathFloor(rawLots / step) * step;
   return MathMax(minLot, MathMin(maxLot, lots));
}

int OnInit()
{
   trade.SetExpertMagicNumber(InpMagicNumber);
   Print("Pipnex Desk Bridge ready on ", InpSymbol, " | Risk: ", InpRiskPercent, "%");
   return(INIT_SUCCEEDED);
}

void ExecutePlanOrder()
{
   if(InpEntryPrice <= 0 || InpStopLoss <= 0 || InpTakeProfit2 <= 0) return;
   double lots = CalculateLotSize(InpSymbol, InpRiskPercent, InpEntryPrice, InpStopLoss);
   if(InpSide == 1)
      trade.BuyLimit(lots, InpEntryPrice, InpSymbol, InpStopLoss, InpTakeProfit2, ORDER_TIME_GTC, 0, "PipnexDesk");
   else
      trade.SellLimit(lots, InpEntryPrice, InpSymbol, InpStopLoss, InpTakeProfit2, ORDER_TIME_GTC, 0, "PipnexDesk");
}

void OnTick()
{
   if(!InpBreakEvenAtTP1 || InpTakeProfit1 <= 0) return;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(!PositionSelectByTicket(ticket)) continue;
      if(PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;
      double openPrice = PositionGetDouble(POSITION_PRICE_OPEN);
      double curSL     = PositionGetDouble(POSITION_SL);
      long   posType   = PositionGetInteger(POSITION_TYPE);
      double bid       = SymbolInfoDouble(InpSymbol, SYMBOL_BID);
      double ask       = SymbolInfoDouble(InpSymbol, SYMBOL_ASK);

      if(posType == POSITION_TYPE_BUY && bid >= InpTakeProfit1 && curSL < openPrice)
         trade.PositionModify(ticket, openPrice, PositionGetDouble(POSITION_TP));
      if(posType == POSITION_TYPE_SELL && ask <= InpTakeProfit1 && (curSL > openPrice || curSL == 0))
         trade.PositionModify(ticket, openPrice, PositionGetDouble(POSITION_TP));
   }
}
`;
}

export function buildMt5OrdersJson(orders: Mt5OrderDoc[], brokerSuffix: string): string {
  const payload = orders.map((order) => ({
    id: order.id,
    planId: order.planId,
    symbol: `${order.symbol}${brokerSuffix || ''}`,
    side: order.side,
    orderType: order.orderType,
    entryPrice: order.entryPrice,
    stopLoss: order.stopLoss,
    takeProfit1: order.takeProfit1,
    takeProfit2: order.takeProfit2,
    lotSize: order.lotSize,
    riskPercent: order.riskPercent,
    magicNumber: order.magicNumber,
    status: order.status,
  }));
  return JSON.stringify({ exportedAt: new Date().toISOString(), orders: payload }, null, 2);
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
