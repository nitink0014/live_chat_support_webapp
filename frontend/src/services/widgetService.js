
import api from './api';

// Get the widget belonging to a particular property
export const getWidget = async (propertyId) => {
    const response = await api.get('/widgets', {
        headers: {
            'x-property-id': propertyId,
        },
    });

    return response.data;
};

// Create a widget for a particular property
export const createWidget = async (propertyId, name) => {
    const response = await api.post(
        '/widgets',
        { name },
        {
            headers: {
                'x-property-id': propertyId,
            },
        }
    );

    return response.data;
};
