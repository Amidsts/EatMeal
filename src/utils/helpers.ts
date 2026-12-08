import axios from "axios";
import { NextFunction, Request, Response } from "express";

export const axiosApi = async <T = any>(
  url: string,
  method: "get" | "post",
  headers?: { [key: string]: any },
  payload?: string | { [key: string]: any },
): Promise<T> => {
  const { data } = await axios<T>({
    method,
    url,
    ...headers,
    data: payload,
  });

  return data;
};

export const asyncWrapper = <T extends Request>(
  fn: (req: T, res: Response, next: NextFunction) => Promise<any>,
) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await fn(req as T, res, next);
    } catch (error) {
      next(error);
    }
  };
};

export function ToLowwercase(text: string) {
  return text.toLowerCase();
}
