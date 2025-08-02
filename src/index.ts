import { AuthService } from "./AuthService";
import { createAxiosInstance } from "./CreateAxiosInstance";

function main() {
  const authService = AuthService.getInstance();
  const axiosInstance = createAxiosInstance(
    "https://jsonplaceholder.typicode.com",
    authService.getAxiosRequestInterceptor(),
    authService.getAxiosResponseInterceptor()
  );

  axiosInstance.get("/posts/1").then((response) => {
    console.log(response.data);
  });
}

main();
