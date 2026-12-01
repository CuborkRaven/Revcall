import uploadCallHandler, { config as uploadConfig } from './upload-call';

export const config = uploadConfig;

export default async function handler(req: any, res: any) {
  return uploadCallHandler(req, res);
}
