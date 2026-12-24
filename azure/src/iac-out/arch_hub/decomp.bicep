@description('Azure region for all resources')
param location string = resourceGroup().location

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

resource nsg_app_appgw 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-app-appgw'
  location: location
  properties: {
    securityRules: [
      {
        name: 'Allow-Web'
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

resource nsg_app_web 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-app-web'
  location: location
  properties: {
    securityRules: [
      {
        name: 'Allow-AppGw-8080'
        properties: {
          priority: 100
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRange: '8080'
          sourceAddressPrefix: '10.10.0.0/24'
          destinationAddressPrefix: '*'
        }
      }
      {
        name: 'Deny-Other-VNet'
        properties: {
          priority: 4000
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

resource nsg_data 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-data'
  location: location
  properties: {
    securityRules: [
      {
        name: 'Allow-Postgres'
        properties: {
          priority: 100
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRange: '5432'
          sourceAddressPrefixes: [
            '10.10.1.0/24'
            '10.12.1.0/24'
          ]
          destinationAddressPrefix: '*'
        }
      }
      {
        name: 'Deny-Other-VNet'
        properties: {
          priority: 4000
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

resource pip_agw_app 'Microsoft.Network/publicIPAddresses@2024-05-01' = {
  name: 'pip-agw-app'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIPAllocationMethod: 'Static'
    publicIPAddressVersion: 'IPv4'
  }
}

resource pip_nat_app 'Microsoft.Network/publicIPAddresses@2024-05-01' = {
  name: 'pip-nat-app'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIPAllocationMethod: 'Static'
    publicIPAddressVersion: 'IPv4'
  }
}

resource nat_app 'Microsoft.Network/natGateways@2024-05-01' = {
  name: 'nat-app'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIpAddresses: [
      {
        id: pip_nat_app.id
      }
    ]
  }
}

resource vnet_app 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-app'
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
            id: nsg_app_appgw.id
          }
        }
      }
      {
        name: 'snet-web'
        properties: {
          addressPrefix: '10.10.1.0/24'
          networkSecurityGroup: {
            id: nsg_app_web.id
          }
          natGateway: {
            id: nat_app.id
          }
          defaultOutboundAccess: false
        }
      }
    ]
  }
}

resource vnet_data 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-data'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.11.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-db'
        properties: {
          addressPrefix: '10.11.1.0/24'
          networkSecurityGroup: {
            id: nsg_data.id
          }
          defaultOutboundAccess: false
        }
      }
    ]
  }
}

resource vnet_shared 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-shared'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.12.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-tools'
        properties: {
          addressPrefix: '10.12.1.0/24'
          defaultOutboundAccess: false
        }
      }
    ]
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

resource vhub_eastus_conn_vnet_app 'Microsoft.Network/virtualHubs/hubVirtualNetworkConnections@2024-05-01' = {
  parent: vhub_eastus
  name: 'conn-vnet-app'
  properties: {
    remoteVirtualNetwork: {
      id: vnet_app.id
    }
  }
}

resource vhub_eastus_conn_vnet_data 'Microsoft.Network/virtualHubs/hubVirtualNetworkConnections@2024-05-01' = {
  parent: vhub_eastus
  name: 'conn-vnet-data'
  properties: {
    remoteVirtualNetwork: {
      id: vnet_data.id
    }
  }
  dependsOn: [
    vhub_eastus_conn_vnet_app
  ]
}

resource vhub_eastus_conn_vnet_shared 'Microsoft.Network/virtualHubs/hubVirtualNetworkConnections@2024-05-01' = {
  parent: vhub_eastus
  name: 'conn-vnet-shared'
  properties: {
    remoteVirtualNetwork: {
      id: vnet_shared.id
    }
  }
  dependsOn: [
    vhub_eastus_conn_vnet_data
  ]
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
      id: pip_agw_app.id
    }
  }
}

resource agw_app 'Microsoft.Network/applicationGateways@2024-05-01' = {
  name: 'agw-app'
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
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-app', 'snet-appgw')
          }
        }
      }
    ]
    frontendIPConfigurations: [
      {
        name: 'frontend-ip'
        properties: {
          publicIPAddress: {
            id: pip_agw_app.id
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
    ]
    probes: [
      {
        name: 'pool-web-probe'
        properties: {
          protocol: 'Http'
          host: '127.0.0.1'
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
            id: resourceId('Microsoft.Network/applicationGateways/probes', 'agw-app', 'pool-web-probe')
          }
        }
      }
    ]
    httpListeners: [
      {
        name: 'http-80'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-app', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-app', 'port-80')
          }
          protocol: 'Http'
        }
      }
      {
        name: 'https-443'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-app', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-app', 'port-443')
          }
          protocol: 'Https'
          sslCertificate: {
            id: resourceId('Microsoft.Network/applicationGateways/sslCertificates', 'agw-app', 'listener-cert')
          }
        }
      }
    ]
    requestRoutingRules: [
      {
        name: 'http-80-rule'
        properties: {
          ruleType: 'Basic'
          priority: 100
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-app', 'http-80')
          }
          backendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-app', 'pool-web')
          }
          backendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-app',
              'pool-web-settings'
            )
          }
        }
      }
      {
        name: 'https-443-rule'
        properties: {
          ruleType: 'Basic'
          priority: 110
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-app', 'https-443')
          }
          backendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-app', 'pool-web')
          }
          backendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-app',
              'pool-web-settings'
            )
          }
        }
      }
    ]
  }
  dependsOn: [
    vnet_app
  ]
}

resource vm_app_web_01_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-app-web-01-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-app', 'snet-web')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.10.1.4'
        }
      }
    ]
  }
  dependsOn: [
    vnet_app
  ]
}

resource vm_app_web_01 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-app-web-01'
  location: location
  zones: [
    '1'
  ]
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
      computerName: 'vm-app-web-01'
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
          id: vm_app_web_01_nic.id
        }
      ]
    }
  }
}

resource vm_app_web_02_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-app-web-02-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-app', 'snet-web')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.10.1.5'
        }
      }
    ]
  }
  dependsOn: [
    vnet_app
  ]
}

resource vm_app_web_02 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-app-web-02'
  location: location
  zones: [
    '2'
  ]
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
      computerName: 'vm-app-web-02'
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
          id: vm_app_web_02_nic.id
        }
      ]
    }
  }
}

resource vm_data_db_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-data-db-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-data', 'snet-db')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.11.1.4'
        }
      }
    ]
  }
  dependsOn: [
    vnet_data
  ]
}

resource vm_data_db 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-data-db'
  location: location
  zones: [
    '1'
  ]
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
      computerName: 'vm-data-db'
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
          id: vm_data_db_nic.id
        }
      ]
    }
  }
}

resource vm_monitor_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-monitor-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-shared', 'snet-tools')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.12.1.4'
        }
      }
    ]
  }
  dependsOn: [
    vnet_shared
  ]
}

resource vm_monitor 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-monitor'
  location: location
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
      computerName: 'vm-monitor'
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
          id: vm_monitor_nic.id
        }
      ]
    }
  }
}
