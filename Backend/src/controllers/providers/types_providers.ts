export interface TransactionProviderHandler {
  initializeTransaction: (params: any) => Promise<Record<string, any>>;
  verifyTransaction: (reference: string) => Promise<Record<string, any>>;
}
