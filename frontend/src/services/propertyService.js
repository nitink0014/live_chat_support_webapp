import api from './api';

export const getMyProperties = async () => {
    const response = await api.get('/properties/my');
    return response.data;
};

export const createProperty = async (organizationId, propertyData) => {
    const response = await api.post(
        `/properties/organizations/${organizationId}`,
        propertyData
    );

    return response.data;
};

export const updateProperty = async (propertyId, propertyData) => {
    const response = await api.patch(
        `/properties/${propertyId}`,
        propertyData,
        {
            headers: {
                'x-property-id': propertyId,
            },
        }
    );

    return response.data;
};

export const updatePropertyStatus = async (propertyId, status) => {
    const response = await api.patch(
        `/properties/${propertyId}/status`,
        { status },
        {
            headers: {
                'x-property-id': propertyId,
            },
        }
    );

    return response.data;
};

// Permanently delete a property and its associated data.
export const deleteProperty = async (propertyId) => {
    const response = await api.delete(
        `/properties/${propertyId}`,
        {
            headers: {
                'x-property-id': propertyId,
            },
        }
    );

    return response.data;
};