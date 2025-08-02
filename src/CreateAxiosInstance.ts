import axios, {
  AxiosInstance,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";

export function createAxiosInstance(
  baseURL: string,
  requestInterceptor: {
    beforeSend: (
      config: InternalAxiosRequestConfig
    ) => InternalAxiosRequestConfig;
    onError: (error: any) => Promise<never>;
    options: { synchronous: boolean };
  },
  responseInterceptor: {
    onFulfilled: (response: AxiosResponse) => AxiosResponse;
    onRejected: (error: any) => Promise<AxiosResponse | never>;
  }
): AxiosInstance {
  const instance = axios.create({
    baseURL,
  });

  instance.interceptors.request.use(
    requestInterceptor.beforeSend,
    requestInterceptor.onError,
    requestInterceptor.options
  );
  instance.interceptors.response.use(
    responseInterceptor.onFulfilled,
    responseInterceptor.onRejected
  );

  return instance;
}
