
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import VisitorChatWidget from '../components/widget/VisitorChatWidget';

function WidgetPreviewPage() {
    const { publicKey } = useParams();

    const [widget, setWidget] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        const fetchWidget = async () => {
            try {
                setLoading(true);
                setError('');

                const apiUrl = (
                    import.meta.env.VITE_API_URL ||
                    'http://localhost:5000/api'
                ).replace(/\/+$/, '');

                const response = await fetch(
                    `${apiUrl}/widgets/public/${encodeURIComponent(publicKey)}`
                );

                const data = await response.json();

                if (!response.ok || !data.success) {
                    throw new Error(
                        data.message || 'Unable to load widget.'
                    );
                }

                setWidget(data.widget);
            } catch (err) {
                setError(err.message || 'Something went wrong.');
            } finally {
                setLoading(false);
            }
        };

        if (publicKey) {
            fetchWidget();
        }
    }, [publicKey]);

    if (loading) {
        return (
            <div className="flex min-h-screen items-center justify-center">
                <p className="text-gray-500">Loading chat widget...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex min-h-screen items-center justify-center p-6">
                <div className="text-center">
                    <h2 className="text-xl font-semibold text-red-600">
                        Widget unavailable
                    </h2>
                    <p className="mt-2 text-sm text-gray-600">
                        {error}
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-100">
            <div className="mx-auto max-w-5xl px-6 py-16">
                <h1 className="text-3xl font-bold text-gray-800">
                    Chat Support Preview
                </h1>

                <p className="mt-3 text-gray-600">
                    This page simulates a website where your chat widget
                    is installed. Click the floating button to open it.
                </p>
            </div>

            <VisitorChatWidget widget={widget} />
        </div>
    );
}

export default WidgetPreviewPage;
