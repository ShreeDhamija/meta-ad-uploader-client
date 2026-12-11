// src/lib/useIntercom.js
import { useEffect, useCallback } from 'react';
import { useAuth } from './AuthContext';

export const useIntercom = (showDefaultLauncher = false, allowUnauthenticated = false) => {

    const { isLoggedIn, userName, userId, userEmail, userCreatedAt, intercomJwt } = useAuth();

    // With a server-signed JWT, user_id and email travel inside the token (Intercom
    // Messenger security). Without one (secret not set on the server) fall back to
    // the old plain identity so chat keeps working.
    const identity = intercomJwt
        ? { name: userName, intercom_user_jwt: intercomJwt }
        : { name: userName, user_id: userId || undefined, email: userEmail || undefined };

    useEffect(() => {
        if ((isLoggedIn && userName) || allowUnauthenticated) {
            // Check if Intercom script is already loaded
            if (!window.Intercom) {
                // Load Intercom script
                const script = document.createElement('script');
                script.type = 'text/javascript';
                script.async = true;
                script.src = 'https://widget.intercom.io/widget/zcgmjurf';

                // Set up Intercom settings
                window.intercomSettings = {
                    app_id: 'zcgmjurf',
                    // Only include user data if logged in
                    ...(isLoggedIn && userName && identity),
                    hide_default_launcher: !showDefaultLauncher
                };

                // Initialize Intercom once script loads
                script.onload = () => {
                    if (window.Intercom) {
                        window.Intercom('boot', window.intercomSettings);
                    }
                };

                document.head.appendChild(script);
            } else {
                // Intercom already loaded, just update
                window.Intercom('update', {
                    ...(isLoggedIn && userName ? identity : {}),
                    hide_default_launcher: !showDefaultLauncher
                });
            }
        }
    }, [isLoggedIn, userName, userId, userEmail, intercomJwt, showDefaultLauncher]);

    const showMessenger = useCallback(() => {
        if (window.Intercom && isLoggedIn) {
            window.Intercom('show');
        }
    }, [isLoggedIn]);

    const hideMessenger = useCallback(() => {
        if (window.Intercom && isLoggedIn) {
            window.Intercom('hide');
        }
    }, [isLoggedIn]);

    return {
        showMessenger,
        hideMessenger,
    };
};