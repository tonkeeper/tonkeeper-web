import { FC, ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

/** Renders `children` and the router's current path, so a test can see where a click led. */
export const PerpsLocationStory: FC<{ children: ReactNode }> = ({ children }) => {
    const { pathname } = useLocation();
    return (
        <>
            {children}
            <output data-testid="location" className="hidden">
                {pathname}
            </output>
        </>
    );
};
