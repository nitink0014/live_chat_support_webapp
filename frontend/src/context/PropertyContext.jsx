
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState,
} from 'react';

import api from '../services/api';
import { deleteProperty as deletePropertyRequest } from '../services/propertyService';
import { useAuth } from './AuthContext';

const PropertyContext = createContext(null);

const STORAGE_KEY = 'chat_support_selected_property';

const setPropertyHeader = (propertyId) => {
    if (propertyId) {
        api.defaults.headers.common['x-property-id'] = propertyId;
    } else {
        delete api.defaults.headers.common['x-property-id'];
    }
};

export const PropertyProvider = ({ children }) => {
    const { isAuthenticated, authLoading } = useAuth();

    const [properties, setProperties] = useState([]);
    const [selectedPropertyId, setSelectedPropertyId] = useState(null);

    const [propertiesLoading, setPropertiesLoading] = useState(true);
    const [propertiesError, setPropertiesError] = useState('');

    // REFRESH PROPERTIES
    const refreshProperties = useCallback(async () => {
        const response = await api.get('/properties/my');

        if (!response.data.success) {
            throw new Error(
                response.data.message || 'Unable to load properties.'
            );
        }

        const propertyList = response.data.properties || [];

        setProperties(propertyList);

        return propertyList;
    }, []);

    // SELECT PROPERTY
    const selectProperty = useCallback((propertyId) => {
        const propertyExists = properties.some(
            (property) =>
                String(property.propertyId) === String(propertyId)
        );

        if (!propertyExists) return false;

        const id = String(propertyId);

        setSelectedPropertyId(id);
        setPropertyHeader(id);
        localStorage.setItem(STORAGE_KEY, id);

        return true;
    }, [properties]);

    // CHANGE PROPERTY STATUS
    const changePropertyStatus = useCallback(
        async (propertyId, status) => {
            if (!['active', 'inactive'].includes(status)) {
                throw new Error('Invalid property status.');
            }

            const response = await api.patch(
                `/properties/${propertyId}/status`,
                { status },
                {
                    headers: {
                        'x-property-id': propertyId,
                    },
                }
            );

            if (!response.data.success) {
                throw new Error(
                    response.data.message ||
                    'Unable to update property status.'
                );
            }

            const updatedProperties = await refreshProperties();

            if (
                String(selectedPropertyId) === String(propertyId) &&
                status === 'inactive'
            ) {
                const nextActiveProperty = updatedProperties.find(
                    (property) =>
                        property.propertyStatus === 'active'
                );

                if (nextActiveProperty) {
                    const nextId = String(nextActiveProperty.propertyId);

                    setSelectedPropertyId(nextId);
                    setPropertyHeader(nextId);
                    localStorage.setItem(STORAGE_KEY, nextId);
                } else {
                    setSelectedPropertyId(null);
                    setPropertyHeader(null);
                    localStorage.removeItem(STORAGE_KEY);
                }
            }

            return response.data;
        },
        [refreshProperties, selectedPropertyId]
    );

    // PERMANENTLY DELETE PROPERTY
    const removePropertyPermanently = useCallback(
        async (propertyId) => {
            const response = await deletePropertyRequest(propertyId);

            if (!response.success) {
                throw new Error(
                    response.message ||
                    'Unable to permanently delete property.'
                );
            }

            // Immediately remove the property from local state.
            const remainingProperties = properties.filter(
                (property) =>
                    String(property.propertyId) !== String(propertyId)
            );

            setProperties(remainingProperties);

            // If the deleted property was selected, choose another active one.
            if (String(selectedPropertyId) === String(propertyId)) {
                const nextProperty =
                    remainingProperties.find(
                        (property) =>
                            property.propertyStatus === 'active'
                    ) ||
                    remainingProperties[0] ||
                    null;

                if (nextProperty) {
                    const nextId = String(nextProperty.propertyId);

                    setSelectedPropertyId(nextId);
                    setPropertyHeader(nextId);
                    localStorage.setItem(STORAGE_KEY, nextId);
                } else {
                    setSelectedPropertyId(null);
                    setPropertyHeader(null);
                    localStorage.removeItem(STORAGE_KEY);
                }
            }

            return response;
        },
        [properties, selectedPropertyId]
    );

    // LOAD PROPERTIES
    useEffect(() => {
        if (authLoading) return;

        let cancelled = false;

        const loadProperties = async () => {
            if (!isAuthenticated) {
                setProperties([]);
                setSelectedPropertyId(null);
                setPropertiesError('');
                setPropertiesLoading(false);

                setPropertyHeader(null);
                localStorage.removeItem(STORAGE_KEY);

                return;
            }

            try {
                setPropertiesLoading(true);
                setPropertiesError('');

                const propertyList = await refreshProperties();

                if (cancelled) return;

                const savedId = localStorage.getItem(STORAGE_KEY);

                const selected =
                    propertyList.find(
                        (property) =>
                            String(property.propertyId) === savedId &&
                            property.propertyStatus === 'active'
                    ) ||
                    propertyList.find(
                        (property) =>
                            property.propertyStatus === 'active'
                    ) ||
                    propertyList[0] ||
                    null;

                if (selected) {
                    const id = String(selected.propertyId);

                    setSelectedPropertyId(id);
                    setPropertyHeader(id);
                    localStorage.setItem(STORAGE_KEY, id);
                } else {
                    setSelectedPropertyId(null);
                    setPropertyHeader(null);
                    localStorage.removeItem(STORAGE_KEY);
                }
            } catch (error) {
                if (cancelled) return;

                setProperties([]);
                setSelectedPropertyId(null);
                setPropertyHeader(null);

                setPropertiesError(
                    error.response?.data?.message ||
                    error.message ||
                    'Unable to load your properties.'
                );
            } finally {
                if (!cancelled) {
                    setPropertiesLoading(false);
                }
            }
        };

        loadProperties();

        return () => {
            cancelled = true;
        };
    }, [isAuthenticated, authLoading, refreshProperties]);

    // SELECTED PROPERTY
    const selectedProperty =
        properties.find(
            (property) =>
                String(property.propertyId) ===
                String(selectedPropertyId)
        ) || null;

    const value = {
        properties,
        selectedProperty,
        selectedPropertyId,

        selectProperty,
        refreshProperties,
        changePropertyStatus,
        removePropertyPermanently,

        propertiesLoading,
        propertiesError,

        organizationName: selectedProperty?.organizationName || '',
        organizationId: selectedProperty?.organizationId || null,

        propertyName: selectedProperty?.propertyName || '',
        propertyId: selectedProperty?.propertyId || null,

        role: selectedProperty?.role || null,
        permissions: selectedProperty?.permissions || {},
    };

    return (
        <PropertyContext.Provider value={value}>
            {children}
        </PropertyContext.Provider>
    );
};

export const useProperty = () => {
    const context = useContext(PropertyContext);

    if (!context) {
        throw new Error(
            'useProperty must be used inside PropertyProvider.'
        );
    }

    return context;
};
