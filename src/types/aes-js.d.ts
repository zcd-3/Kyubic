declare module "aes-js" {
  interface CbcCipher {
    encrypt(data: Uint8Array): Uint8Array;
    decrypt(data: Uint8Array): Uint8Array;
  }

  interface AesJs {
    ModeOfOperation: {
      cbc: new (key: Uint8Array, iv: Uint8Array) => CbcCipher;
    };
  }

  const aesjs: AesJs;
  export default aesjs;
}
