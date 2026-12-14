import { IStorage } from '../Storage';
import { AppKey } from '../Keys';

export async function getExtensionOpenInWindow(storage: IStorage): Promise<boolean> {
    return (await storage.get<boolean>(AppKey.EXTENSION_OPEN_IN_WINDOW)) === true;
}

export async function setExtensionOpenInWindow(storage: IStorage, value: boolean) {
    await storage.set(AppKey.EXTENSION_OPEN_IN_WINDOW, value);
}
