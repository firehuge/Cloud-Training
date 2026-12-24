@description('Azure region for all resources')
param location string = resourceGroup().location

@description('Storage account the Functions runtime uses for its own state')
param functionStorageName string = 'stfn${uniqueString(resourceGroup().id)}'

@description('Base64 PFX certificate for HTTPS listeners')
@secure()
param sslCertData string

@description('Password of the PFX certificate')
@secure()
param sslCertPassword string

@description('Admin user on the VMs')
param adminUsername string = 'azureuser'

@description('SSH public key for the VMs')
param sshPublicKey string

@description('Entra object ID of bob@contoso.com')
param bobObjectId string

resource nsg_appgw 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-appgw'
  location: location
  properties: {
    securityRules: [
      {
        name: 'Allow-HTTP'
        properties: {
          priority: 100
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRanges: [
            '80'
            '443'
          ]
          sourceAddressPrefix: 'Internet'
          destinationAddressPrefix: '*'
        }
      }
      {
        name: 'Allow-GatewayManager'
        properties: {
          priority: 110
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRange: '65200-65535'
          sourceAddressPrefix: 'GatewayManager'
          destinationAddressPrefix: '*'
        }
      }
    ]
  }
}

resource nsg_web 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-web'
  location: location
  properties: {
    securityRules: [
      {
        name: 'Allow-AppGw-8080'
        properties: {
          priority: 200
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRange: '8080'
          sourceAddressPrefix: '10.10.0.0/24'
          destinationAddressPrefix: '*'
        }
      }
    ]
  }
}

resource nsg_db 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-db'
  location: location
  properties: {
    securityRules: [
      {
        name: 'Allow-Web-SQL'
        properties: {
          priority: 100
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRange: '1433'
          sourceAddressPrefix: '10.10.1.0/24'
          destinationAddressPrefix: '*'
        }
      }
      {
        name: 'Deny-Other-VNet'
        properties: {
          priority: 200
          direction: 'Inbound'
          access: 'Deny'
          protocol: '*'
          sourcePortRange: '*'
          destinationPortRange: '*'
          sourceAddressPrefix: 'VirtualNetwork'
          destinationAddressPrefix: '*'
        }
      }
    ]
  }
}

resource rt_web 'Microsoft.Network/routeTables@2024-05-01' = {
  name: 'rt-web'
  location: location
  properties: {
    disableBgpRoutePropagation: false
    routes: [
      {
        name: 'default-internet'
        properties: {
          addressPrefix: '0.0.0.0/0'
          nextHopType: 'Internet'
        }
      }
      {
        name: 'fw'
        properties: {
          addressPrefix: '10.99.0.0/16'
          nextHopType: 'VirtualAppliance'
          nextHopIpAddress: '10.20.1.4'
        }
      }
    ]
  }
}

resource pip_agw_prod 'Microsoft.Network/publicIPAddresses@2024-05-01' = {
  name: 'pip-agw-prod'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIPAllocationMethod: 'Static'
    publicIPAddressVersion: 'IPv4'
    dnsSettings: {
      domainNameLabel: 'pip-agw-prod'
    }
  }
}

resource pip_nat_web 'Microsoft.Network/publicIPAddresses@2024-05-01' = {
  name: 'pip-nat-web'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIPAllocationMethod: 'Static'
    publicIPAddressVersion: 'IPv4'
  }
}

resource pip_z 'Microsoft.Network/publicIPAddresses@2024-05-01' = {
  name: 'pip-z'
  location: location
  sku: {
    name: 'Standard'
  }
  zones: [
    '1'
    '2'
    '3'
  ]
  properties: {
    publicIPAllocationMethod: 'Static'
    publicIPAddressVersion: 'IPv4'
  }
}

resource nat_web 'Microsoft.Network/natGateways@2024-05-01' = {
  name: 'nat-web'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIpAddresses: [
      {
        id: pip_nat_web.id
      }
    ]
  }
}

resource vnet_prod_web 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-prod-web'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.10.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-appgw'
        properties: {
          addressPrefix: '10.10.0.0/24'
          networkSecurityGroup: {
            id: nsg_appgw.id
          }
          serviceEndpoints: [
            {
              service: 'Microsoft.Web'
            }
          ]
        }
      }
      {
        name: 'snet-web'
        properties: {
          addressPrefix: '10.10.1.0/24'
          networkSecurityGroup: {
            id: nsg_web.id
          }
          routeTable: {
            id: rt_web.id
          }
          natGateway: {
            id: nat_web.id
          }
          serviceEndpoints: [
            {
              service: 'Microsoft.Storage'
            }
          ]
          defaultOutboundAccess: false
        }
      }
      {
        name: 'snet-functions'
        properties: {
          addressPrefix: '10.10.2.0/24'
          serviceEndpoints: [
            {
              service: 'Microsoft.Storage'
            }
          ]
          delegations: [
            {
              name: 'functions'
              properties: {
                serviceName: 'Microsoft.Web/serverFarms'
              }
            }
          ]
        }
      }
    ]
  }
}

resource vnet_prod_data 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-prod-data'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.20.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-db'
        properties: {
          addressPrefix: '10.20.1.0/24'
          networkSecurityGroup: {
            id: nsg_db.id
          }
          defaultOutboundAccess: false
        }
      }
    ]
  }
}

resource vnet_prod_web_to_vnet_prod_data 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings@2024-05-01' = {
  parent: vnet_prod_web
  name: 'to-vnet-prod-data'
  properties: {
    remoteVirtualNetwork: {
      id: vnet_prod_data.id
    }
    allowVirtualNetworkAccess: true
    allowForwardedTraffic: true
  }
}

resource vnet_prod_data_to_vnet_prod_web 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings@2024-05-01' = {
  parent: vnet_prod_data
  name: 'to-vnet-prod-web'
  properties: {
    remoteVirtualNetwork: {
      id: vnet_prod_web.id
    }
    allowVirtualNetworkAccess: true
    allowForwardedTraffic: true
  }
}

resource vwan_main 'Microsoft.Network/virtualWans@2024-05-01' = {
  name: 'vwan-main'
  location: location
  properties: {
    type: 'Standard'
  }
}

resource vhub_eastus 'Microsoft.Network/virtualHubs@2024-05-01' = {
  name: 'vhub-eastus'
  location: location
  properties: {
    addressPrefix: '10.100.0.0/23'
    sku: 'Standard'
    virtualWan: {
      id: vwan_main.id
    }
  }
}

resource vhub_eastus_conn_vnet_prod_web 'Microsoft.Network/virtualHubs/hubVirtualNetworkConnections@2024-05-01' = {
  parent: vhub_eastus
  name: 'conn-vnet-prod-web'
  properties: {
    remoteVirtualNetwork: {
      id: vnet_prod_web.id
    }
  }
}

resource vhub_eastus_conn_vnet_prod_data 'Microsoft.Network/virtualHubs/hubVirtualNetworkConnections@2024-05-01' = {
  parent: vhub_eastus
  name: 'conn-vnet-prod-data'
  properties: {
    remoteVirtualNetwork: {
      id: vnet_prod_data.id
    }
    routingConfiguration: {
      associatedRouteTable: {
        id: vhub_eastus_defaultRouteTable.id
      }
      propagatedRouteTables: {
        labels: [
          'none'
        ]
        ids: [
          {
            id: resourceId('Microsoft.Network/virtualHubs/hubRouteTables', 'vhub-eastus', 'noneRouteTable')
          }
        ]
      }
    }
  }
  dependsOn: [
    vhub_eastus_conn_vnet_prod_web
  ]
}

resource vhub_eastus_defaultRouteTable 'Microsoft.Network/virtualHubs/hubRouteTables@2024-05-01' = {
  parent: vhub_eastus
  name: 'defaultRouteTable'
  properties: {
    labels: [
      'default'
    ]
    routes: [
      {
        name: 'static-1'
        destinationType: 'CIDR'
        destinations: [
          '10.20.0.0/16'
        ]
        nextHopType: 'ResourceId'
        nextHop: vhub_eastus_conn_vnet_prod_data.id
      }
    ]
  }
}

resource id_web_vms 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-web-vms'
  location: location
}

resource id_func_upload 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-func-upload'
  location: location
}

resource stprodassets 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'stprodassets'
  location: location
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    accessTier: 'Hot'
    allowBlobPublicAccess: true
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    networkAcls: {
      bypass: 'AzureServices'
      defaultAction: 'Deny'
      virtualNetworkRules: [
        {
          id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-web', 'snet-web')
          action: 'Allow'
        }
        {
          id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-web', 'snet-functions')
          action: 'Allow'
        }
      ]
    }
  }
  dependsOn: [
    vnet_prod_web
  ]
}

resource stprodassets_default 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: stprodassets
  name: 'default'
}

resource stprodassets_default_public_assets 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: stprodassets_default
  name: 'public-assets'
  properties: {
    publicAccess: 'Blob'
  }
}

resource stprodassets_default_uploads 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: stprodassets_default
  name: 'uploads'
  properties: {
    publicAccess: 'None'
  }
}

resource functionStorage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: functionStorageName
  location: location
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
}

resource plan_functions 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: 'plan-functions'
  location: location
  sku: {
    name: 'B1'
    tier: 'Basic'
  }
  kind: 'linux'
  properties: {
    reserved: true
  }
}

resource func_api 'Microsoft.Web/sites@2023-12-01' = {
  name: 'func-api'
  location: location
  kind: 'functionapp,linux'
  properties: {
    serverFarmId: plan_functions.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'DOTNET-ISOLATED|10.0'
      alwaysOn: true
      minTlsVersion: '1.2'
      ipSecurityRestrictionsDefaultAction: 'Deny'
      ipSecurityRestrictions: [
        {
          name: 'app-gateway-1'
          action: 'Allow'
          priority: 100
          vnetSubnetResourceId: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-web', 'snet-appgw')
        }
        {
          name: 'app-gateway-2'
          action: 'Allow'
          priority: 101
          vnetSubnetResourceId: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-web', 'snet-appgw')
        }
      ]
      appSettings: [
        {
          name: 'AzureWebJobsStorage'
          value: 'DefaultEndpointsProtocol=https;AccountName=${functionStorageName};AccountKey=${listKeys(functionStorage.id,'2023-05-01').keys[0].value};EndpointSuffix=${environment().suffixes.storage}'
        }
        {
          name: 'FUNCTIONS_EXTENSION_VERSION'
          value: '~4'
        }
        {
          name: 'FUNCTIONS_WORKER_RUNTIME'
          value: 'dotnet-isolated'
        }
      ]
    }
  }
  dependsOn: [
    vnet_prod_web
  ]
}

resource func_upload 'Microsoft.Web/sites@2023-12-01' = {
  name: 'func-upload'
  location: location
  kind: 'functionapp,linux'
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${id_func_upload.id}': {}
    }
  }
  properties: {
    serverFarmId: plan_functions.id
    httpsOnly: true
    virtualNetworkSubnetId: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-web', 'snet-functions')
    siteConfig: {
      linuxFxVersion: 'PYTHON|3.12'
      alwaysOn: true
      minTlsVersion: '1.2'
      appSettings: [
        {
          name: 'AzureWebJobsStorage'
          value: 'DefaultEndpointsProtocol=https;AccountName=${functionStorageName};AccountKey=${listKeys(functionStorage.id,'2023-05-01').keys[0].value};EndpointSuffix=${environment().suffixes.storage}'
        }
        {
          name: 'FUNCTIONS_EXTENSION_VERSION'
          value: '~4'
        }
        {
          name: 'FUNCTIONS_WORKER_RUNTIME'
          value: 'python'
        }
        {
          name: 'DATA_STORAGE_ACCOUNT'
          value: 'stprodassets'
        }
        {
          name: 'DATA_CONTAINER'
          value: 'uploads'
        }
        {
          name: 'AZURE_CLIENT_ID'
          value: reference(id_func_upload.id, '2023-01-31').clientId
        }
      ]
    }
  }
  dependsOn: [
    vnet_prod_web
  ]
}

resource waf_edge 'Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies@2024-05-01' = {
  name: 'waf-edge'
  location: location
  properties: {
    policySettings: {
      state: 'Enabled'
      mode: 'Prevention'
      requestBodyCheck: true
      maxRequestBodySizeInKb: 128
      fileUploadLimitInMb: 100
    }
    customRules: [
      {
        name: 'BlockPath1'
        priority: 10
        state: 'Enabled'
        ruleType: 'MatchRule'
        action: 'Block'
        matchConditions: [
          {
            matchVariables: [
              {
                variableName: 'RequestUri'
              }
            ]
            operator: 'BeginsWith'
            matchValues: [
              '/admin'
            ]
            transforms: [
              'Lowercase'
            ]
          }
        ]
      }
      {
        name: 'BlockRateLimit2'
        priority: 20
        state: 'Enabled'
        ruleType: 'RateLimitRule'
        rateLimitDuration: 'FiveMins'
        rateLimitThreshold: 2000
        groupByUserSession: [
          {
            groupByVariables: [
              {
                variableName: 'ClientAddr'
              }
            ]
          }
        ]
        action: 'Block'
        matchConditions: [
          {
            matchVariables: [
              {
                variableName: 'RequestUri'
              }
            ]
            operator: 'Any'
            matchValues: []
          }
        ]
      }
      {
        name: 'AllowSourceIp3'
        priority: 30
        state: 'Enabled'
        ruleType: 'MatchRule'
        action: 'Allow'
        matchConditions: [
          {
            matchVariables: [
              {
                variableName: 'RemoteAddr'
              }
            ]
            operator: 'IPMatch'
            matchValues: [
              '198.51.100.0/24'
            ]
          }
        ]
      }
      {
        name: 'BlockAll4'
        priority: 40
        state: 'Enabled'
        ruleType: 'MatchRule'
        action: 'Block'
        matchConditions: [
          {
            matchVariables: [
              {
                variableName: 'RequestUri'
              }
            ]
            operator: 'Any'
            matchValues: []
          }
        ]
      }
    ]
    managedRules: {
      managedRuleSets: [
        {
          ruleSetType: 'Microsoft_DefaultRuleSet'
          ruleSetVersion: '2.1'
        }
      ]
    }
  }
}

resource company_local 'Microsoft.Network/dnsZones@2018-05-01' = {
  name: 'company.local'
  location: 'global'
}

resource company_local_app 'Microsoft.Network/dnsZones/A@2018-05-01' = {
  parent: company_local
  name: 'app'
  properties: {
    TTL: 60
    targetResource: {
      id: pip_agw_prod.id
    }
  }
}

resource company_local_web 'Microsoft.Network/dnsZones/CNAME@2018-05-01' = {
  parent: company_local
  name: 'web'
  properties: {
    TTL: 300
    CNAMERecord: {
      cname: reference(pip_agw_prod.id, '2024-05-01').dnsSettings.fqdn
    }
  }
}

resource Microsoft_Network_dnsZones_A_company_local 'Microsoft.Network/dnsZones/A@2018-05-01' = {
  parent: company_local
  name: '@'
  properties: {
    TTL: 60
    targetResource: {
      id: pip_agw_prod.id
    }
  }
}

resource company_local_dev 'Microsoft.Network/dnsZones/A@2018-05-01' = {
  parent: company_local
  name: '*.dev'
  properties: {
    TTL: 120
    ARecords: [
      {
        ipv4Address: '198.51.100.9'
      }
    ]
  }
}

resource company_local_docs 'Microsoft.Network/dnsZones/CNAME@2018-05-01' = {
  parent: company_local
  name: 'docs'
  properties: {
    TTL: 60
    CNAMERecord: {
      cname: 'example.com'
    }
  }
}

resource company_local_db 'Microsoft.Network/dnsZones/A@2018-05-01' = {
  parent: company_local
  name: 'db'
  properties: {
    TTL: 60
    targetResource: {
      id: pip_z.id
    }
  }
}

resource agw_prod 'Microsoft.Network/applicationGateways@2024-05-01' = {
  name: 'agw-prod'
  location: location
  properties: {
    sku: {
      name: 'WAF_v2'
      tier: 'WAF_v2'
      capacity: 1
    }
    firewallPolicy: {
      id: waf_edge.id
    }
    sslCertificates: [
      {
        name: 'listener-cert'
        properties: {
          data: sslCertData
          password: sslCertPassword
        }
      }
    ]
    gatewayIPConfigurations: [
      {
        name: 'gateway-ip'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-web', 'snet-appgw')
          }
        }
      }
    ]
    frontendIPConfigurations: [
      {
        name: 'frontend-ip'
        properties: {
          publicIPAddress: {
            id: pip_agw_prod.id
          }
        }
      }
    ]
    frontendPorts: [
      {
        name: 'port-80'
        properties: {
          port: 80
        }
      }
      {
        name: 'port-443'
        properties: {
          port: 443
        }
      }
      {
        name: 'port-8443'
        properties: {
          port: 8443
        }
      }
    ]
    backendAddressPools: [
      {
        name: 'pool-web'
        properties: {
          backendAddresses: [
            {
              ipAddress: '10.10.1.4'
            }
            {
              ipAddress: '10.10.1.5'
            }
          ]
        }
      }
      {
        name: 'pool-api'
        properties: {
          backendAddresses: [
            {
              fqdn: reference(func_api.id, '2023-12-01').defaultHostName
            }
          ]
        }
      }
    ]
    probes: [
      {
        name: 'pool-web-probe'
        properties: {
          protocol: 'Http'
          host: '127.0.0.1'
          path: '/health'
          port: 9090
          interval: 30
          timeout: 30
          unhealthyThreshold: 3
          match: {
            statusCodes: [
              '200'
            ]
          }
        }
      }
      {
        name: 'pool-api-probe'
        properties: {
          protocol: 'Https'
          pickHostNameFromBackendHttpSettings: true
          path: '/health'
          interval: 30
          timeout: 30
          unhealthyThreshold: 3
          match: {
            statusCodes: [
              '200'
            ]
          }
        }
      }
    ]
    backendHttpSettingsCollection: [
      {
        name: 'pool-web-settings'
        properties: {
          port: 8080
          protocol: 'Http'
          cookieBasedAffinity: 'Disabled'
          requestTimeout: 30
          probe: {
            id: resourceId('Microsoft.Network/applicationGateways/probes', 'agw-prod', 'pool-web-probe')
          }
        }
      }
      {
        name: 'pool-api-settings'
        properties: {
          port: 443
          protocol: 'Https'
          cookieBasedAffinity: 'Disabled'
          requestTimeout: 30
          pickHostNameFromBackendAddress: true
          probe: {
            id: resourceId('Microsoft.Network/applicationGateways/probes', 'agw-prod', 'pool-api-probe')
          }
        }
      }
    ]
    httpListeners: [
      {
        name: 'http-80'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-prod', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-prod', 'port-80')
          }
          protocol: 'Http'
        }
      }
      {
        name: 'https-443'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-prod', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-prod', 'port-443')
          }
          protocol: 'Https'
          sslCertificate: {
            id: resourceId('Microsoft.Network/applicationGateways/sslCertificates', 'agw-prod', 'listener-cert')
          }
        }
      }
      {
        name: 'https-8443'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-prod', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-prod', 'port-8443')
          }
          protocol: 'Https'
          sslCertificate: {
            id: resourceId('Microsoft.Network/applicationGateways/sslCertificates', 'agw-prod', 'listener-cert')
          }
        }
      }
    ]
    urlPathMaps: [
      {
        name: 'http-80-paths'
        properties: {
          defaultBackendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-prod', 'pool-web')
          }
          defaultBackendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-prod',
              'pool-web-settings'
            )
          }
          pathRules: [
            {
              name: 'path-1'
              properties: {
                paths: [
                  '/api/*'
                ]
                backendAddressPool: {
                  id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-prod', 'pool-api')
                }
                backendHttpSettings: {
                  id: resourceId(
                    'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
                    'agw-prod',
                    'pool-api-settings'
                  )
                }
              }
            }
          ]
        }
      }
      {
        name: 'https-443-paths'
        properties: {
          defaultBackendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-prod', 'pool-web')
          }
          defaultBackendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-prod',
              'pool-web-settings'
            )
          }
          pathRules: [
            {
              name: 'path-1'
              properties: {
                paths: [
                  '/api/*'
                ]
                backendAddressPool: {
                  id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-prod', 'pool-api')
                }
                backendHttpSettings: {
                  id: resourceId(
                    'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
                    'agw-prod',
                    'pool-api-settings'
                  )
                }
              }
            }
          ]
        }
      }
    ]
    requestRoutingRules: [
      {
        name: 'http-80-rule'
        properties: {
          ruleType: 'PathBasedRouting'
          priority: 100
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-prod', 'http-80')
          }
          urlPathMap: {
            id: resourceId('Microsoft.Network/applicationGateways/urlPathMaps', 'agw-prod', 'http-80-paths')
          }
        }
      }
      {
        name: 'https-443-rule'
        properties: {
          ruleType: 'PathBasedRouting'
          priority: 110
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-prod', 'https-443')
          }
          urlPathMap: {
            id: resourceId('Microsoft.Network/applicationGateways/urlPathMaps', 'agw-prod', 'https-443-paths')
          }
        }
      }
      {
        name: 'https-8443-rule'
        properties: {
          ruleType: 'Basic'
          priority: 120
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-prod', 'https-8443')
          }
          backendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-prod', 'pool-web')
          }
          backendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-prod',
              'pool-web-settings'
            )
          }
        }
      }
    ]
  }
  dependsOn: [
    vnet_prod_web
  ]
}

resource agw_int 'Microsoft.Network/applicationGateways@2024-05-01' = {
  name: 'agw-int'
  location: location
  properties: {
    sku: {
      name: 'Standard_v2'
      tier: 'Standard_v2'
      capacity: 1
    }
    sslCertificates: [
      {
        name: 'listener-cert'
        properties: {
          data: sslCertData
          password: sslCertPassword
        }
      }
    ]
    gatewayIPConfigurations: [
      {
        name: 'gateway-ip'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-web', 'snet-appgw')
          }
        }
      }
    ]
    frontendIPConfigurations: [
      {
        name: 'frontend-ip'
        properties: {
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.10.0.10'
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-web', 'snet-appgw')
          }
        }
      }
    ]
    frontendPorts: [
      {
        name: 'port-80'
        properties: {
          port: 80
        }
      }
      {
        name: 'port-443'
        properties: {
          port: 443
        }
      }
      {
        name: 'port-8443'
        properties: {
          port: 8443
        }
      }
    ]
    backendAddressPools: [
      {
        name: 'pool-web'
        properties: {
          backendAddresses: [
            {
              ipAddress: '10.10.1.4'
            }
            {
              ipAddress: '10.10.1.5'
            }
          ]
        }
      }
      {
        name: 'pool-api'
        properties: {
          backendAddresses: [
            {
              fqdn: reference(func_api.id, '2023-12-01').defaultHostName
            }
          ]
        }
      }
    ]
    probes: [
      {
        name: 'pool-web-probe'
        properties: {
          protocol: 'Http'
          host: '127.0.0.1'
          path: '/health'
          port: 9090
          interval: 30
          timeout: 30
          unhealthyThreshold: 3
          match: {
            statusCodes: [
              '200'
            ]
          }
        }
      }
      {
        name: 'pool-api-probe'
        properties: {
          protocol: 'Https'
          pickHostNameFromBackendHttpSettings: true
          path: '/health'
          interval: 30
          timeout: 30
          unhealthyThreshold: 3
          match: {
            statusCodes: [
              '200'
            ]
          }
        }
      }
    ]
    backendHttpSettingsCollection: [
      {
        name: 'pool-web-settings'
        properties: {
          port: 8080
          protocol: 'Http'
          cookieBasedAffinity: 'Disabled'
          requestTimeout: 30
          probe: {
            id: resourceId('Microsoft.Network/applicationGateways/probes', 'agw-int', 'pool-web-probe')
          }
        }
      }
      {
        name: 'pool-api-settings'
        properties: {
          port: 443
          protocol: 'Https'
          cookieBasedAffinity: 'Disabled'
          requestTimeout: 30
          pickHostNameFromBackendAddress: true
          probe: {
            id: resourceId('Microsoft.Network/applicationGateways/probes', 'agw-int', 'pool-api-probe')
          }
        }
      }
    ]
    httpListeners: [
      {
        name: 'http-80'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-int', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-int', 'port-80')
          }
          protocol: 'Http'
        }
      }
      {
        name: 'https-443'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-int', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-int', 'port-443')
          }
          protocol: 'Https'
          sslCertificate: {
            id: resourceId('Microsoft.Network/applicationGateways/sslCertificates', 'agw-int', 'listener-cert')
          }
        }
      }
      {
        name: 'https-8443'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-int', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-int', 'port-8443')
          }
          protocol: 'Https'
          sslCertificate: {
            id: resourceId('Microsoft.Network/applicationGateways/sslCertificates', 'agw-int', 'listener-cert')
          }
        }
      }
    ]
    urlPathMaps: [
      {
        name: 'http-80-paths'
        properties: {
          defaultBackendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-int', 'pool-web')
          }
          defaultBackendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-int',
              'pool-web-settings'
            )
          }
          pathRules: [
            {
              name: 'path-1'
              properties: {
                paths: [
                  '/api/*'
                ]
                backendAddressPool: {
                  id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-int', 'pool-api')
                }
                backendHttpSettings: {
                  id: resourceId(
                    'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
                    'agw-int',
                    'pool-api-settings'
                  )
                }
              }
            }
          ]
        }
      }
      {
        name: 'https-443-paths'
        properties: {
          defaultBackendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-int', 'pool-web')
          }
          defaultBackendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-int',
              'pool-web-settings'
            )
          }
          pathRules: [
            {
              name: 'path-1'
              properties: {
                paths: [
                  '/api/*'
                ]
                backendAddressPool: {
                  id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-int', 'pool-api')
                }
                backendHttpSettings: {
                  id: resourceId(
                    'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
                    'agw-int',
                    'pool-api-settings'
                  )
                }
              }
            }
          ]
        }
      }
    ]
    requestRoutingRules: [
      {
        name: 'http-80-rule'
        properties: {
          ruleType: 'PathBasedRouting'
          priority: 100
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-int', 'http-80')
          }
          urlPathMap: {
            id: resourceId('Microsoft.Network/applicationGateways/urlPathMaps', 'agw-int', 'http-80-paths')
          }
        }
      }
      {
        name: 'https-443-rule'
        properties: {
          ruleType: 'PathBasedRouting'
          priority: 110
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-int', 'https-443')
          }
          urlPathMap: {
            id: resourceId('Microsoft.Network/applicationGateways/urlPathMaps', 'agw-int', 'https-443-paths')
          }
        }
      }
      {
        name: 'https-8443-rule'
        properties: {
          ruleType: 'Basic'
          priority: 120
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-int', 'https-8443')
          }
          backendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-int', 'pool-web')
          }
          backendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-int',
              'pool-web-settings'
            )
          }
        }
      }
    ]
  }
  dependsOn: [
    vnet_prod_web
  ]
}

resource vm_web_01_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-web-01-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-web', 'snet-web')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.10.1.4'
        }
      }
    ]
  }
  dependsOn: [
    vnet_prod_web
  ]
}

resource vm_web_01 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-web-01'
  location: location
  zones: [
    '1'
  ]
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${id_web_vms.id}': {}
    }
  }
  properties: {
    hardwareProfile: {
      vmSize: 'Standard_B2s'
    }
    storageProfile: {
      imageReference: {
        publisher: 'Canonical'
        offer: 'ubuntu-24_04-lts'
        sku: 'server'
        version: 'latest'
      }
      osDisk: {
        createOption: 'FromImage'
        managedDisk: {
          storageAccountType: 'StandardSSD_LRS'
        }
      }
    }
    osProfile: {
      computerName: 'vm-web-01'
      adminUsername: adminUsername
      linuxConfiguration: {
        disablePasswordAuthentication: true
        ssh: {
          publicKeys: [
            {
              path: '/home/${adminUsername}/.ssh/authorized_keys'
              keyData: sshPublicKey
            }
          ]
        }
      }
    }
    networkProfile: {
      networkInterfaces: [
        {
          id: vm_web_01_nic.id
        }
      ]
    }
  }
}

resource vm_web_02_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-web-02-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-web', 'snet-web')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.10.1.5'
        }
      }
    ]
  }
  dependsOn: [
    vnet_prod_web
  ]
}

resource vm_web_02 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-web-02'
  location: location
  zones: [
    '2'
  ]
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${id_web_vms.id}': {}
    }
  }
  properties: {
    hardwareProfile: {
      vmSize: 'Standard_D2s_v5'
    }
    storageProfile: {
      imageReference: {
        publisher: 'Canonical'
        offer: 'ubuntu-24_04-lts'
        sku: 'server'
        version: 'latest'
      }
      osDisk: {
        createOption: 'FromImage'
        managedDisk: {
          storageAccountType: 'StandardSSD_LRS'
        }
      }
    }
    osProfile: {
      computerName: 'vm-web-02'
      adminUsername: adminUsername
      linuxConfiguration: {
        disablePasswordAuthentication: true
        ssh: {
          publicKeys: [
            {
              path: '/home/${adminUsername}/.ssh/authorized_keys'
              keyData: sshPublicKey
            }
          ]
        }
      }
    }
    networkProfile: {
      networkInterfaces: [
        {
          id: vm_web_02_nic.id
        }
      ]
    }
  }
}

resource vm_db_01_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm_db.01-nic'
  location: location
  properties: {
    enableIPForwarding: true
    networkSecurityGroup: {
      id: nsg_db.id
    }
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-prod-data', 'snet-db')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.20.1.4'
          publicIPAddress: {
            id: pip_z.id
          }
        }
      }
    ]
  }
  dependsOn: [
    vnet_prod_data
  ]
}

resource vm_db_01 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm_db.01'
  location: location
  zones: [
    '3'
  ]
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${id_web_vms.id}': {}
    }
  }
  properties: {
    hardwareProfile: {
      vmSize: 'Standard_D2s_v5'
    }
    storageProfile: {
      imageReference: {
        publisher: 'Canonical'
        offer: 'ubuntu-24_04-lts'
        sku: 'server'
        version: 'latest'
      }
      osDisk: {
        createOption: 'FromImage'
        managedDisk: {
          storageAccountType: 'StandardSSD_LRS'
        }
      }
    }
    osProfile: {
      computerName: 'vm-db-01'
      adminUsername: adminUsername
      linuxConfiguration: {
        disablePasswordAuthentication: true
        ssh: {
          publicKeys: [
            {
              path: '/home/${adminUsername}/.ssh/authorized_keys'
              keyData: sshPublicKey
            }
          ]
        }
      }
    }
    networkProfile: {
      networkInterfaces: [
        {
          id: vm_db_01_nic.id
        }
      ]
    }
  }
}

resource id_VM_Operator_s 'Microsoft.Authorization/roleDefinitions@2022-04-01' = {
  name: guid(resourceGroup().id, 'VM Operator\'s')
  properties: {
    roleName: 'VM Operator\'s'
    description: 'Custom role.'
    type: 'CustomRole'
    permissions: [
      {
        actions: [
          'Microsoft.Compute/virtualMachines/read'
        ]
        notActions: []
        dataActions: []
        notDataActions: []
      }
    ]
    assignableScopes: [
      resourceGroup().id
    ]
  }
}

resource id_bobObjectId_Microsoft_Authorization_roleDefinitions_acdd72a7_3385_48ef_bd42_f606fba81ae7 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(
    resourceGroup().id,
    bobObjectId,
    subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'acdd72a7-3385-48ef-bd42-f606fba81ae7')
  )
  properties: {
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      'acdd72a7-3385-48ef-bd42-f606fba81ae7'
    )
    principalId: bobObjectId
    principalType: 'User'
  }
}

resource Microsoft_Storage_storageAccounts_stprodassets_Microsoft_ManagedIdentity_userAssignedIdentities_id_web_vms_Microsoft_Authorization_roleDefinitions_2a2b9908_6ea1_4ae2_8e65_a410df84e7d1 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: stprodassets
  name: guid(
    stprodassets.id,
    id_web_vms.id,
    subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '2a2b9908-6ea1-4ae2-8e65-a410df84e7d1')
  )
  properties: {
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      '2a2b9908-6ea1-4ae2-8e65-a410df84e7d1'
    )
    principalId: reference(id_web_vms.id, '2023-01-31').principalId
    principalType: 'ServicePrincipal'
  }
}

resource Microsoft_Storage_storageAccounts_stprodassets_Microsoft_ManagedIdentity_userAssignedIdentities_id_func_upload_Microsoft_Authorization_roleDefinitions_ba92f5b4_2d11_453d_a403_e96b0029c9fe 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: stprodassets
  name: guid(
    stprodassets.id,
    id_func_upload.id,
    subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'ba92f5b4-2d11-453d-a403-e96b0029c9fe')
  )
  properties: {
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      'ba92f5b4-2d11-453d-a403-e96b0029c9fe'
    )
    principalId: reference(id_func_upload.id, '2023-01-31').principalId
    principalType: 'ServicePrincipal'
  }
}

resource id_Microsoft_ManagedIdentity_userAssignedIdentities_id_web_vms_Microsoft_Authorization_roleDefinitions_id_VM_Operator_s 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(resourceGroup().id, id_web_vms.id, id_VM_Operator_s.id)
  properties: {
    roleDefinitionId: id_VM_Operator_s.id
    principalId: reference(id_web_vms.id, '2023-01-31').principalId
    principalType: 'ServicePrincipal'
  }
}

resource Microsoft_Compute_virtualMachines_vm_web_01_bobObjectId_Microsoft_Authorization_roleDefinitions_9980e02c_c2be_4d73_94e8_173b1dc7cf3c 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: vm_web_01
  name: guid(
    vm_web_01.id,
    bobObjectId,
    subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '9980e02c-c2be-4d73-94e8-173b1dc7cf3c')
  )
  properties: {
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      '9980e02c-c2be-4d73-94e8-173b1dc7cf3c'
    )
    principalId: bobObjectId
    principalType: 'User'
  }
}

resource Microsoft_Network_virtualNetworks_vnet_prod_web_bobObjectId_Microsoft_Authorization_roleDefinitions_4d97b98b_1d4f_4787_a291_c67834d212e7 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: vnet_prod_web
  name: guid(
    vnet_prod_web.id,
    bobObjectId,
    subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4d97b98b-1d4f-4787-a291-c67834d212e7')
  )
  properties: {
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      '4d97b98b-1d4f-4787-a291-c67834d212e7'
    )
    principalId: bobObjectId
    principalType: 'User'
  }
}
