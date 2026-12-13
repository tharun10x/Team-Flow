import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8080/api`,
    headers:{
        "Content-Type":"application/json"
    }
});

api.interceptors.request.use(
    (config)=>{
        const token = localStorage.getItem('token');

        if(token&& config.headers){
            config.headers.Authorization=`Bearer ${token}`;
        }
        return config;
    },
    (error)=>{
        return Promise.reject(error);
    }
)

api.interceptors.response.use(
    (response)=>response,
    (error)=>{
        const token = localStorage.getItem('token');
        // Only for the current token: a wrong password at login is also a 401,
        // and a late reply to an old request mustn't sign out a new session
        if (error.response?.status === 401 && token
            && error.config?.headers?.Authorization === `Bearer ${token}`
            && !error.config.url?.includes('auth/')) {
            localStorage.removeItem('token');
            window.dispatchEvent(new Event('session-expired'));
        }
        return Promise.reject(error);
    }
)

export default api;
